import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './db.js';

const ENCRYPTION_KEY = crypto
  .createHash('sha256')
  .update(process.env.APP_SECRET || 'al-nour-property-hospitality-secret-key-2026')
  .digest();

export type StaffRole =
  | 'Super Admin'
  | 'Property Manager'
  | 'Receptionist'
  | 'Accountant'
  | 'Restaurant Manager'
  | 'Kitchen Staff'
  | 'Housekeeping'
  | 'Maintenance Staff'
  | 'Driver / Tour Guide'
  | 'Security';

export interface AuthSession {
  token: string;
  user_type: 'staff' | 'resident';
  user_id: number;
  role: string;
  full_name: string;
  two_factor_verified: boolean;
  allowed_tabs?: string[];
}

export interface AuthedRequest extends Request {
  auth?: AuthSession;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function encryptSensitive(plainText: string): string {
  if (!plainText) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitive(cipherText: string): string {
  if (!cipherText || !cipherText.includes(':')) return cipherText;
  try {
    const [ivHex, tagHex, encHex] = cipherText.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      ENCRYPTION_KEY,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '[ENCRYPTED]';
  }
}

export function maskIdNumber(raw: string): string {
  if (!raw) return '****';
  const trimmed = raw.trim();
  if (trimmed.length <= 4) return '*'.repeat(trimmed.length);
  return `${trimmed.slice(0, 2)}${'*'.repeat(Math.max(3, trimmed.length - 5))}${trimmed.slice(-3)}`;
}

export const PII_AUTHORIZED_ROLES: StaffRole[] = [
  'Super Admin',
  'Property Manager',
  'Receptionist',
  'Security',
];

export function canViewSensitiveIds(role?: string): boolean {
  return Boolean(role && PII_AUTHORIZED_ROLES.includes(role as StaffRole));
}

export function createSession(
  userType: 'staff' | 'resident',
  userId: number,
  role: string,
  twoFactorVerified = true
): string {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO sessions (token, user_type, user_id, role, two_factor_verified, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(token, userType, userId, role, twoFactorVerified ? 1 : 0, expiresAt);
  return token;
}

export function getSessionFromToken(token?: string): AuthSession | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT token, user_type, user_id, role, two_factor_verified, expires_at
       FROM sessions WHERE token = ?`
    )
    .get(token) as
    | {
        token: string;
        user_type: 'staff' | 'resident';
        user_id: number;
        role: string;
        two_factor_verified: number;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  let fullName = row.role;
  let allowedTabs: string[] = [];
  if (row.user_type === 'staff') {
    const staff = db
      .prepare('SELECT full_name, allowed_tabs_json FROM staff_users WHERE id = ?')
      .get(row.user_id) as { full_name: string; allowed_tabs_json?: string } | undefined;
    if (staff) {
      fullName = staff.full_name;
      try {
        const parsed = JSON.parse(staff.allowed_tabs_json || '[]');
        if (Array.isArray(parsed) && parsed.length > 0) {
          allowedTabs = parsed;
        }
      } catch {
        allowedTabs = [];
      }
    }
    if (allowedTabs.length === 0) {
      const roleRow = db
        .prepare('SELECT allowed_tabs_json FROM staff_roles WHERE name = ?')
        .get(row.role) as { allowed_tabs_json?: string } | undefined;
      if (roleRow?.allowed_tabs_json) {
        try {
          const parsedRole = JSON.parse(roleRow.allowed_tabs_json);
          if (Array.isArray(parsedRole)) allowedTabs = parsedRole;
        } catch {
          allowedTabs = [];
        }
      }
    }
  } else {
    const res = db
      .prepare('SELECT full_name FROM residents WHERE id = ?')
      .get(row.user_id) as { full_name: string } | undefined;
    if (res) fullName = res.full_name;
  }

  return {
    token: row.token,
    user_type: row.user_type,
    user_id: row.user_id,
    role: row.role,
    full_name: fullName,
    two_factor_verified: Boolean(row.two_factor_verified),
    allowed_tabs: allowedTabs,
  };
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const queryToken = req.query.token;
  if (typeof queryToken === 'string' && queryToken.length > 10) {
    return queryToken;
  }
  return undefined;
}

export function requireStaff(allowedRoles?: StaffRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const session = getSessionFromToken(token);
    if (!session || session.user_type !== 'staff') {
      res.status(401).json({ error: 'Staff authentication required' });
      return;
    }
    if (!session.two_factor_verified) {
      res.status(403).json({ error: 'Two-factor authentication verification required' });
      return;
    }
    if (
      allowedRoles &&
      allowedRoles.length > 0 &&
      session.role !== 'Super Admin' &&
      !allowedRoles.includes(session.role as StaffRole) &&
      !(session.allowed_tabs && session.allowed_tabs.length > 0)
    ) {
      res.status(403).json({ error: `Role '${session.role}' is not authorized for this action` });
      return;
    }
    req.auth = session;
    next();
  };
}

export function requireResident(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const session = getSessionFromToken(token);
  if (!session || session.user_type !== 'resident') {
    res.status(401).json({ error: 'Resident authentication required' });
    return;
  }
  if (!session.two_factor_verified) {
    res.status(403).json({ error: 'Two-factor authentication verification required' });
    return;
  }
  req.auth = session;
  next();
}
