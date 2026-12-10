import type { Request, Response, NextFunction } from 'express';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyJwtToken } from '../lib/security.ts';
import { db } from '../db/index.ts';
import { barbers, clients, roles, users } from '../db/schema.ts';
import { ensureBaseCatalog } from '../db/seed.ts';

export type AppRole = 'admin' | 'barbero' | 'cliente';

export interface AuthUserContext {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: AppRole;
  barberId: number | null;
  clientId: number | null;
}

export interface AuthRequest extends Request {
  authUser?: AuthUserContext;
}

async function resolveUserContextByUserId(userId: number): Promise<AuthUserContext | null> {
  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
      isActive: users.isActive,
      roleName: roles.name,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  const u = rows[0];
  if (!u || !u.isActive) return null;

  const barberRow = await db
    .select({ id: barbers.id })
    .from(barbers)
    .where(eq(barbers.userId, u.id))
    .limit(1);

  const clientRow = await db
    .select({ id: clients.id })
    .from(clients)
    .where(eq(clients.userId, u.id))
    .limit(1);

  return {
    id: u.id,
    uid: u.uid,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    role: u.roleName as AppRole,
    barberId: barberRow[0]?.id ?? null,
    clientId: clientRow[0]?.id ?? null,
  };
}

export async function syncFirebaseUser(
  uid: string,
  email: string,
  displayName?: string,
): Promise<AuthUserContext> {
  await ensureBaseCatalog();

  const existingByUid = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  if (existingByUid[0]) {
    const ctx = await resolveUserContextByUserId(existingByUid[0].id);
    if (ctx) return ctx;
  }

  // Also check if an account already exists with this email and link UID
  const normalizedEmail = email.trim().toLowerCase();
  const existingByEmail = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existingByEmail[0]) {
    await db
      .update(users)
      .set({ uid, updatedAt: new Date() })
      .where(eq(users.id, existingByEmail[0].id));
    const ctx = await resolveUserContextByUserId(existingByEmail[0].id);
    if (ctx) return ctx;
  }

  // Determine role: if no admin exists yet, first Google user (or ADMIN_EMAIL) becomes admin
  const adminRoleRows = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, 'admin'))
    .limit(1);
  const clientRoleRows = await db
    .select({ id: roles.id })
    .from(roles)
    .where(eq(roles.name, 'cliente'))
    .limit(1);

  const adminRoleId = adminRoleRows[0]!.id;
  const clientRoleId = clientRoleRows[0]!.id;

  const [{ count: adminCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.roleId, adminRoleId));

  const configuredAdminEmail = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
  const shouldBeAdmin =
    adminCount === 0 || (configuredAdminEmail && normalizedEmail === configuredAdminEmail);

  const chosenRoleId = shouldBeAdmin ? adminRoleId : clientRoleId;
  const resolvedName =
    displayName?.trim() || normalizedEmail.split('@')[0] || 'Usuario Barbería';

  const inserted = await db
    .insert(users)
    .values({
      uid,
      roleId: chosenRoleId,
      fullName: resolvedName,
      email: normalizedEmail,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email: normalizedEmail, updatedAt: new Date() },
    })
    .returning();

  const createdUser = inserted[0]!;

  if (!shouldBeAdmin) {
    await db.insert(clients).values({
      userId: createdUser.id,
      fullName: resolvedName,
      phone: 'Pendiente',
      email: normalizedEmail,
    });
  }

  const ctx = await resolveUserContextByUserId(createdUser.id);
  if (!ctx) {
    throw new Error('User account is inactive.');
  }
  return ctx;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'No autorizado: falta el token de sesión.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'No autorizado: token vacío.' });
    return;
  }

  // 1. Try verifying as our signed JWT token first if it looks like an app JWT or fallback to Firebase
  try {
    const jwtPayload = verifyJwtToken(token);
    const ctx = await resolveUserContextByUserId(jwtPayload.userId);
    if (!ctx) {
      res.status(401).json({ error: 'Cuenta inactiva o no encontrada.' });
      return;
    }
    req.authUser = ctx;
    next();
    return;
  } catch {
    // Not an app-signed JWT; verify as Firebase ID Token
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email;
    if (!email) {
      res.status(401).json({ error: 'El token no contiene correo electrónico.' });
      return;
    }
    req.authUser = await syncFirebaseUser(decoded.uid, email, decoded.name);
    next();
  } catch (error) {
    console.error('Authentication verification failed:', error);
    res.status(401).json({ error: 'Sesión expirada o token inválido.' });
  }
};

export const requireRole = (...allowedRoles: AppRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'No autorizado.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: 'Acceso denegado: no cuentas con permisos suficientes para esta acción.',
      });
      return;
    }
    next();
  };
};
