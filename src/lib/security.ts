import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const FALLBACK_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const configured = process.env['JWT_SECRET'];
  return configured && configured.trim().length >= 16 ? configured.trim() : FALLBACK_JWT_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuffer = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (keyBuffer.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuffer, derived);
  } catch {
    return false;
  }
}

export interface JwtPayload {
  sub: string;
  userId: number;
  email: string;
  role: string;
}

export function signJwtToken(payload: JwtPayload): string {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: '12h',
    issuer: 'aurelia-barberia',
  });
}

export function verifyJwtToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, getJwtSecret(), {
    issuer: 'aurelia-barberia',
  });
  if (typeof decoded === 'string' || !decoded || typeof decoded['userId'] !== 'number') {
    throw new Error('Invalid JWT payload');
  }
  return decoded as unknown as JwtPayload;
}
