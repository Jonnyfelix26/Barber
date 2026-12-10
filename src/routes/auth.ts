import crypto from 'node:crypto';
import express from 'express';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { barbers, clients, roles, users } from '../db/schema.ts';
import { ensureBaseCatalog } from '../db/seed.ts';
import { hashPassword, signJwtToken, verifyPassword } from '../lib/security.ts';
import { requireAuth, type AuthRequest, type AppRole } from '../middleware/auth.ts';

export const authRouter = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

authRouter.get('/status', async (_req, res) => {
  try {
    await ensureBaseCatalog();
    const adminRoleRows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, 'admin'))
      .limit(1);

    const adminRoleId = adminRoleRows[0]?.id;
    let hasAdmin = false;
    if (adminRoleId) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.roleId, adminRoleId));
      hasAdmin = count > 0;
    }

    res.json({ hasAdmin });
  } catch (error) {
    console.error('Auth status check failed:', error);
    res.status(500).json({ error: 'No se pudo consultar el estado del sistema.' });
  }
});

authRouter.post('/bootstrap-admin', async (req, res) => {
  try {
    await ensureBaseCatalog();
    const { fullName, email, phone, password } = req.body ?? {};

    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Ingresa un nombre completo válido.' });
      return;
    }
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = hashPassword(password);

    const created = await db.transaction(async (tx) => {
      const adminRoleRows = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.name, 'admin'))
        .limit(1);
      const adminRoleId = adminRoleRows[0]!.id;

      const [{ count: adminCount }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.roleId, adminRoleId));

      if (adminCount > 0) {
        return { conflict: 'Ya existe un administrador configurado en el sistema.' as const };
      }

      const existingEmail = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (existingEmail[0]) {
        return { conflict: 'El correo electrónico ya está registrado.' as const };
      }

      const uid = `local_${crypto.randomUUID()}`;
      const inserted = await tx
        .insert(users)
        .values({
          uid,
          roleId: adminRoleId,
          fullName: fullName.trim(),
          email: normalizedEmail,
          phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
          passwordHash,
          isActive: true,
        })
        .returning();

      return { user: inserted[0]! };
    });

    if ('conflict' in created) {
      res.status(409).json({ error: created.conflict });
      return;
    }

    const token = signJwtToken({
      sub: created.user.uid,
      userId: created.user.id,
      email: created.user.email,
      role: 'admin',
    });

    res.status(201).json({
      token,
      user: {
        id: created.user.id,
        uid: created.user.uid,
        email: created.user.email,
        fullName: created.user.fullName,
        phone: created.user.phone,
        role: 'admin' as AppRole,
        barberId: null,
        clientId: null,
      },
    });
  } catch (error) {
    console.error('Bootstrap admin failed:', error);
    res.status(500).json({ error: 'No se pudo configurar la cuenta de administrador.' });
  }
});

authRouter.post('/register', async (req, res) => {
  try {
    await ensureBaseCatalog();
    const { fullName, email, phone, password } = req.body ?? {};

    if (typeof fullName !== 'string' || fullName.trim().length < 2) {
      res.status(400).json({ error: 'Ingresa tu nombre y apellido.' });
      return;
    }
    if (typeof phone !== 'string' || phone.trim().length < 6) {
      res.status(400).json({ error: 'Ingresa un número de celular válido.' });
      return;
    }
    if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
      res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing[0]) {
      res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
      return;
    }

    const clientRoleRows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.name, 'cliente'))
      .limit(1);
    const clientRoleId = clientRoleRows[0]!.id;

    const passwordHash = hashPassword(password);
    const uid = `local_${crypto.randomUUID()}`;

    const result = await db.transaction(async (tx) => {
      const [createdUser] = await tx
        .insert(users)
        .values({
          uid,
          roleId: clientRoleId,
          fullName: fullName.trim(),
          email: normalizedEmail,
          phone: phone.trim(),
          passwordHash,
          isActive: true,
        })
        .returning();

      const [createdClient] = await tx
        .insert(clients)
        .values({
          userId: createdUser!.id,
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: normalizedEmail,
        })
        .returning();

      return { user: createdUser!, client: createdClient! };
    });

    const token = signJwtToken({
      sub: result.user.uid,
      userId: result.user.id,
      email: result.user.email,
      role: 'cliente',
    });

    res.status(201).json({
      token,
      user: {
        id: result.user.id,
        uid: result.user.uid,
        email: result.user.email,
        fullName: result.user.fullName,
        phone: result.user.phone,
        role: 'cliente' as AppRole,
        barberId: null,
        clientId: result.client.id,
      },
    });
  } catch (error) {
    console.error('User registration failed:', error);
    res.status(500).json({ error: 'No se pudo completar el registro.' });
  }
});

authRouter.post('/login', async (req, res) => {
  try {
    await ensureBaseCatalog();
    const { email, password } = req.body ?? {};

    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Ingresa correo y contraseña.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        passwordHash: users.passwordHash,
        isActive: users.isActive,
        roleName: roles.name,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    const userRow = rows[0];
    if (!userRow || !verifyPassword(password, userRow.passwordHash)) {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
      return;
    }

    if (!userRow.isActive) {
      res.status(403).json({ error: 'Tu cuenta se encuentra desactivada. Contacta al administrador.' });
      return;
    }

    const barberRow = await db
      .select({ id: barbers.id })
      .from(barbers)
      .where(eq(barbers.userId, userRow.id))
      .limit(1);

    const clientRow = await db
      .select({ id: clients.id })
      .from(clients)
      .where(eq(clients.userId, userRow.id))
      .limit(1);

    const token = signJwtToken({
      sub: userRow.uid,
      userId: userRow.id,
      email: userRow.email,
      role: userRow.roleName,
    });

    res.json({
      token,
      user: {
        id: userRow.id,
        uid: userRow.uid,
        email: userRow.email,
        fullName: userRow.fullName,
        phone: userRow.phone,
        role: userRow.roleName as AppRole,
        barberId: barberRow[0]?.id ?? null,
        clientId: clientRow[0]?.id ?? null,
      },
    });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: 'Error al iniciar sesión.' });
  }
});

authRouter.post('/google-sync', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

authRouter.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authUser = req.authUser!;
    const { fullName, phone } = req.body ?? {};
    const updates: Partial<{ fullName: string; phone: string | null; updatedAt: Date }> = {
      updatedAt: new Date(),
    };

    if (typeof fullName === 'string' && fullName.trim().length >= 2) {
      updates.fullName = fullName.trim();
    }
    if (typeof phone === 'string') {
      updates.phone = phone.trim() || null;
    }

    await db.update(users).set(updates).where(eq(users.id, authUser.id));

    if (authUser.clientId) {
      const clientUpdates: Partial<{ fullName: string; phone: string; updatedAt: Date }> = {
        updatedAt: new Date(),
      };
      if (updates.fullName) clientUpdates.fullName = updates.fullName;
      if (updates.phone) clientUpdates.phone = updates.phone;
      await db.update(clients).set(clientUpdates).where(eq(clients.id, authUser.clientId));
    }

    res.json({
      user: {
        ...authUser,
        fullName: updates.fullName ?? authUser.fullName,
        phone: updates.phone !== undefined ? updates.phone : authUser.phone,
      },
    });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'No se pudo actualizar tu perfil.' });
  }
});
