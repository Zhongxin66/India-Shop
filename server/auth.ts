import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import { createAsyncSemaphore } from './security.ts';

const scryptSemaphore = createAsyncSemaphore(16);

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  defaultPaymentMethod: string;
  vipLevel: string;
  creditScore: number;
  balance: number;
  accountStatus: 'active' | 'frozen';
  createdAt: string;
}

export interface AuthedRequest extends Request {
  authUser?: AuthUser;
}

export interface AdminRequest extends Request {
  adminRole?: 'admin' | 'staff';
}

function scryptAsync(password: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export async function hashPasswordAsync(password: string): Promise<string | null> {
  if (!scryptSemaphore.tryAcquire()) return null;
  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = (await scryptAsync(password, salt, 64)).toString('hex');
    return `${salt}:${derived}`;
  } finally {
    scryptSemaphore.release();
  }
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export async function verifyPasswordAsync(
  password: string,
  storedHash: string
): Promise<boolean | 'busy'> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  if (!scryptSemaphore.tryAcquire()) return 'busy';
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = await scryptAsync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  } finally {
    scryptSemaphore.release();
  }
}

interface TokenPayload {
  sub: string;
  phone?: string;
  email?: string;
  role?: 'customer' | 'admin' | 'staff';
  exp: number;
}

export function verifyFixedSecret(input: string, secret: string): boolean {
  const a = crypto.createHmac('sha256', SIGNING_SECRET).update(input).digest();
  const b = crypto.createHmac('sha256', SIGNING_SECRET).update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

export function signAuthToken(userId: string, phone: string): string {
  const payload: TokenPayload = {
    sub: userId,
    phone,
    role: 'customer',
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function signAdminToken(role: 'admin' | 'staff' = 'admin'): string {
  const payload: TokenPayload = {
    sub: role,
    phone: role,
    role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!decoded.sub || typeof decoded.exp !== 'number') {
      return null;
    }
    if (decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function getUserById(userId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT id, name, email, phone, default_payment_method, vip_level, credit_score, balance, account_status, created_at
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        name: string;
        email: string;
        phone: string;
        default_payment_method: string;
        vip_level: string;
        credit_score: number;
        balance: number;
        account_status: string;
        created_at: string;
      }
    | undefined;

  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone.startsWith('fb:') ? '' : row.phone,
    defaultPaymentMethod: row.default_payment_method,
    vipLevel: row.vip_level ?? 'VIP 1',
    creditScore: typeof row.credit_score === 'number' ? row.credit_score : 100,
    balance: typeof row.balance === 'number' ? row.balance : 0,
    accountStatus: row.account_status === 'frozen' ? 'frozen' : 'active',
    createdAt: row.created_at,
  };
}

export function requireTokenUser(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  const user = getUserById(payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Account not found. Please sign in again.' });
    return;
  }

  req.authUser = user;
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireTokenUser(req, res, () => {
    if (req.authUser?.accountStatus === 'frozen') {
      res.status(403).json({
        error:
          'Account has been frozen due to wrong and duplicate order from sale data record, Please contact customer service.',
        code: 'ACCOUNT_FROZEN',
      });
      return;
    }
    next();
  });
}

export function requireAdminOrStaff(
  req: AdminRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyAuthToken(token);
  if (
    !payload ||
    (payload.role !== 'admin' && payload.role !== 'staff') ||
    payload.sub !== payload.role
  ) {
    res.status(403).json({ error: 'Admin or staff privileges required.' });
    return;
  }

  req.adminRole = payload.role;
  next();
}

export function requireAdmin(req: AdminRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyAuthToken(token);
  if (!payload || payload.role !== 'admin' || payload.sub !== 'admin') {
    res.status(403).json({ error: 'Full admin privileges required.' });
    return;
  }

  req.adminRole = 'admin';
  next();
}
