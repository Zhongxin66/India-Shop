import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  hashPassword,
  hashPasswordAsync,
  requireAdmin,
  requireAdminOrStaff,
  signAdminToken,
  verifyFixedSecret,
  verifyPassword,
  verifyPasswordAsync,
  type AdminRequest,
} from './auth.ts';
import { createAuthFailureTracker, createRateLimiter } from './security.ts';
import {
  blockRegistrationKey,
  listBlockedRegistrations,
  listRegistrationIps,
  unblockRegistrationKey,
  upsertBlockedRegistration,
  upsertRegistrationIp,
} from './registrationGuard.ts';
import { db, uploadsDir } from './db.ts';
import {
  CATEGORIES,
  type CategoryId,
  type Product,
  type SvgArtKey,
} from '../src/shared/catalog.ts';
import { normalizeIndianPhone } from '../src/shared/phone.ts';
import {
  isSyntheticPhoneEmail,
  syntheticEmailToPhone,
} from '../src/shared/firebasePhoneAuth.ts';
import { getCommissionPackage } from '../src/shared/commission.ts';
import { generateTrackingRouteMapSvg } from './trackingMap.ts';

const ALLOWED_CATEGORIES = new Set<CategoryId>(CATEGORIES.map((c) => c.id));
const ALLOWED_SVG_KEYS = new Set<SvgArtKey>([
  'madhubani',
  'bag',
  'textiles',
  'others',
  'woodcraft',
]);
const ALLOWED_PAYMENT_METHODS = new Set([
  'UPI (Google Pay)',
  'Credit / Debit Card',
  'NetBanking',
  'Cash on Delivery',
]);

const DELIVERY_HUB_PHOTO = '/src/assets/images/delivery_tracking_hub_1796294769549.jpg';
const DELIVERY_DOORSTEP_PHOTO =
  '/src/assets/images/delivery_tracking_doorstep_1796294769885.jpg';

const CHECKPOINT_STAGE_PHOTOS: Record<string, string> = {
  'Start delivery': DELIVERY_HUB_PHOTO,
  '10% delivery from company': DELIVERY_HUB_PHOTO,
  'Middle way from company and user address': DELIVERY_HUB_PHOTO,
  'Arrive door step': DELIVERY_DOORSTEP_PHOTO,
  'Origin Dispatch Hub': DELIVERY_HUB_PHOTO,
  'Regional Transit Hub': DELIVERY_HUB_PHOTO,
  'Out for Delivery': DELIVERY_DOORSTEP_PHOTO,
  'Doorstep Delivered': DELIVERY_DOORSTEP_PHOTO,
};

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isSafeImagePath(value: string): boolean {
  if (!value) return true;
  if (value.startsWith('/src/assets/images/') && !value.includes('..')) return true;
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(value) && !value.includes('..')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function matchesImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === 'jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'gif') {
    const sig = buf.subarray(0, 6).toString('ascii');
    return sig === 'GIF87a' || sig === 'GIF89a';
  }
  if (ext === 'webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export interface ProductDbRow {
  id: string;
  code: string;
  title: string;
  category: string;
  price: number;
  original_price: number | null;
  discount_label: string | null;
  rating: number;
  review_count: number;
  artisan: string;
  origin: string;
  description: string;
  materials: string;
  dimensions: string;
  featured: number;
  wishlist_only: number;
  image: string | null;
  svg_key: string | null;
  created_at: string;
  updated_at: string;
}

export function mapProductRow(row: ProductDbRow): Product {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    category: row.category as CategoryId,
    price: row.price,
    originalPrice: row.original_price ?? undefined,
    discountLabel: row.discount_label ?? undefined,
    rating: row.rating,
    reviewCount: row.review_count,
    artisan: row.artisan,
    origin: row.origin,
    description: row.description,
    materials: row.materials,
    dimensions: row.dimensions,
    featured: Boolean(row.featured),
    wishlistOnly: Boolean(row.wishlist_only),
    image: row.image ?? undefined,
    svgKey: (row.svg_key as SvgArtKey | null) ?? undefined,
  };
}

export function listAllProductsFromDb(): Product[] {
  const rows = db
    .prepare('SELECT * FROM products ORDER BY code ASC, created_at ASC')
    .all() as unknown as ProductDbRow[];
  return rows.map(mapProductRow);
}

export function getProductFromDb(id: string): Product | undefined {
  const row = db
    .prepare('SELECT * FROM products WHERE id = ?')
    .get(id) as unknown as ProductDbRow | undefined;
  return row ? mapProductRow(row) : undefined;
}

function getEnvAdminPasscode(): string {
  return typeof process.env.ADMIN_PASSCODE === 'string'
    ? process.env.ADMIN_PASSCODE.trim()
    : '';
}

function getStoredAdminHash(): string | null {
  const row = db
    .prepare("SELECT value FROM admin_settings WHERE key = 'admin_passcode_hash'")
    .get() as { value: string } | undefined;
  return row?.value ?? null;
}

function getEnvStaffPasscode(): string {
  return typeof process.env.STAFF_ADMIN_PASSCODE === 'string'
    ? process.env.STAFF_ADMIN_PASSCODE.trim()
    : '';
}

function getStoredStaffHash(): string | null {
  const row = db
    .prepare("SELECT value FROM admin_settings WHERE key = 'staff_passcode_hash'")
    .get() as { value: string } | undefined;
  return row?.value ?? null;
}

function getStaffAllowSensitiveEdits(): boolean {
  const row = db
    .prepare("SELECT value FROM admin_settings WHERE key = 'staff_allow_sensitive_user_edits'")
    .get() as { value: string } | undefined;
  return row?.value !== 'false';
}

function upsertAdminSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO admin_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, new Date().toISOString());
}

export interface CompanyBranding {
  companyName: string;
  logoUrl: string;
}

export function getCompanyBranding(): CompanyBranding {
  const nameRow = db
    .prepare("SELECT value FROM admin_settings WHERE key = 'company_name'")
    .get() as { value: string } | undefined;
  const logoRow = db
    .prepare("SELECT value FROM admin_settings WHERE key = 'company_logo_url'")
    .get() as { value: string } | undefined;

  const companyName = cleanText(nameRow?.value, 80) || 'KalaKart';
  const rawLogo = cleanText(logoRow?.value, 500);
  const logoUrl = rawLogo && isSafeImagePath(rawLogo) ? rawLogo : '';

  return { companyName, logoUrl };
}

export const adminRouter = express.Router();

const adminAuthLimiter = createRateLimiter({
  name: 'admin-auth',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  maxKeys: 5000,
  message: 'Too many admin sign-in attempts. Please wait a few minutes and try again.',
});

const adminUploadLimiter = createRateLimiter({
  name: 'admin-upload',
  windowMs: 10 * 60 * 1000,
  maxRequests: 30,
  maxKeys: 2000,
  message: 'Too many upload or restore requests. Please wait a moment and try again.',
});

const adminLoginFailures = createAuthFailureTracker({
  maxFailures: 6,
  windowMs: 15 * 60 * 1000,
  blockMs: 10 * 60 * 1000,
});

// Check whether Admin & Staff login are initialized
adminRouter.get('/status', (_req, res) => {
  const envPass = getEnvAdminPasscode();
  const storedHash = getStoredAdminHash();
  const envStaffPass = getEnvStaffPasscode();
  const storedStaffHash = getStoredStaffHash();
  res.json({
    initialized: Boolean(envPass || storedHash),
    usesEnvPasscode: Boolean(envPass),
    staffConfigured: Boolean(envStaffPass || storedStaffHash),
    staffUsesEnvPasscode: Boolean(envStaffPass),
  });
});

// One-time bootstrap admin passcode setup when ADMIN_PASSCODE is unset
adminRouter.post('/setup', adminAuthLimiter, async (req, res) => {
  const envPass = getEnvAdminPasscode();
  if (envPass) {
    res.status(403).json({
      error: 'Admin passcode is managed via server environment configuration.',
    });
    return;
  }
  if (getStoredAdminHash()) {
    res.status(403).json({
      error: 'Admin passcode has already been claimed. Please sign in.',
    });
    return;
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 6 || passcode.length > 128) {
    res.status(400).json({ error: 'Admin passcode must be 6–128 characters.' });
    return;
  }

  const hash = await hashPasswordAsync(passcode);
  if (!hash) {
    res.setHeader('Retry-After', '5');
    res.status(503).json({ error: 'Server is busy. Please try again in a moment.' });
    return;
  }
  upsertAdminSetting('admin_passcode_hash', hash);

  res.status(201).json({
    token: signAdminToken('admin'),
    role: 'admin',
    staffPermissions: {
      allowSensitiveUserEdits: getStaffAllowSensitiveEdits(),
    },
  });
});

// Admin or Staff login (routes to 'admin' or 'staff' role based on passcode)
adminRouter.post('/login', adminAuthLimiter, async (req, res) => {
  if (adminLoginFailures.checkBlocked(req, res)) {
    return;
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode || passcode.length > 128) {
    res.status(400).json({ error: 'Please enter an admin or staff passcode.' });
    return;
  }

  const envPass = getEnvAdminPasscode();
  const storedHash = getStoredAdminHash();

  if (!envPass && !storedHash) {
    res.status(400).json({
      error: 'Admin passcode is not set yet. Complete initial setup first.',
    });
    return;
  }

  const fullAdminResult = envPass
    ? verifyFixedSecret(passcode, envPass)
    : await verifyPasswordAsync(passcode, storedHash!);

  if (fullAdminResult === 'busy') {
    res.setHeader('Retry-After', '5');
    res.status(503).json({ error: 'Server is busy. Please try again in a moment.' });
    return;
  }

  if (fullAdminResult) {
    adminLoginFailures.recordSuccess(req);
    res.json({
      token: signAdminToken('admin'),
      role: 'admin',
      staffPermissions: {
        allowSensitiveUserEdits: getStaffAllowSensitiveEdits(),
      },
    });
    return;
  }

  const envStaffPass = getEnvStaffPasscode();
  const storedStaffHash = getStoredStaffHash();
  const staffResult = envStaffPass
    ? verifyFixedSecret(passcode, envStaffPass)
    : storedStaffHash
      ? await verifyPasswordAsync(passcode, storedStaffHash)
      : false;

  if (staffResult === 'busy') {
    res.setHeader('Retry-After', '5');
    res.status(503).json({ error: 'Server is busy. Please try again in a moment.' });
    return;
  }

  if (staffResult) {
    adminLoginFailures.recordSuccess(req);
    res.json({
      token: signAdminToken('staff'),
      role: 'staff',
      staffPermissions: {
        allowSensitiveUserEdits: getStaffAllowSensitiveEdits(),
      },
    });
    return;
  }

  adminLoginFailures.recordFailure(req);
  res.status(401).json({ error: 'Invalid passcode.' });
});

// Full-Admin-only Staff Access configuration
adminRouter.get('/staff-config', requireAdmin, (_req, res) => {
  const envStaffPass = getEnvStaffPasscode();
  const storedStaffHash = getStoredStaffHash();
  res.json({
    staffConfigured: Boolean(envStaffPass || storedStaffHash),
    staffUsesEnvPasscode: Boolean(envStaffPass),
    allowSensitiveUserEdits: getStaffAllowSensitiveEdits(),
  });
});

// Full-Admin-only view and management of blocked spam IPs and phone prefixes
adminRouter.get('/security/blocks', requireAdmin, (_req, res) => {
  res.json({ blocks: listBlockedRegistrations() });
});

adminRouter.post('/security/block', requireAdmin, (req, res) => {
  const rawIp = typeof req.body?.ip === 'string' ? req.body.ip.trim() : '';
  const reason =
    typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim().slice(0, 240)
      : 'Manually blocked by admin';
  if (!rawIp || rawIp.length > 80 || !/^[a-fA-F0-9:.]+$/.test(rawIp)) {
    res.status(400).json({ error: 'Enter a valid IPv4 or IPv6 address.' });
    return;
  }
  blockRegistrationKey('ip', rawIp, reason);
  res.json({ ok: true, blocks: listBlockedRegistrations() });
});

adminRouter.post('/security/unblock', requireAdmin, (req, res) => {
  const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
  if (!key || key.length > 200) {
    res.status(400).json({ error: 'Valid block key is required.' });
    return;
  }
  const removed = unblockRegistrationKey(key);
  res.json({ ok: true, removed });
});

adminRouter.put('/staff-config', requireAdmin, (req, res) => {
  const envStaffPass = getEnvStaffPasscode();
  const clearStaffPasscode = Boolean(req.body?.clearStaffPasscode);
  const rawStaffPasscode =
    typeof req.body?.staffPasscode === 'string' ? req.body.staffPasscode.trim() : '';

  if (clearStaffPasscode) {
    if (envStaffPass) {
      res.status(400).json({
        error: 'Staff passcode is set via STAFF_ADMIN_PASSCODE environment variable.',
      });
      return;
    }
    db.prepare("DELETE FROM admin_settings WHERE key = 'staff_passcode_hash'").run();
  } else if (rawStaffPasscode) {
    if (envStaffPass) {
      res.status(400).json({
        error: 'Staff passcode is managed via STAFF_ADMIN_PASSCODE environment variable.',
      });
      return;
    }
    if (rawStaffPasscode.length < 6 || rawStaffPasscode.length > 128) {
      res.status(400).json({ error: 'Staff passcode must be 6–128 characters.' });
      return;
    }
    const envAdmin = getEnvAdminPasscode();
    const storedAdminHash = getStoredAdminHash();
    const matchesAdmin = envAdmin
      ? verifyFixedSecret(rawStaffPasscode, envAdmin)
      : storedAdminHash
        ? verifyPassword(rawStaffPasscode, storedAdminHash)
        : false;
    if (matchesAdmin) {
      res.status(400).json({
        error: 'Staff passcode must be different from your Full Admin passcode.',
      });
      return;
    }
    upsertAdminSetting('staff_passcode_hash', hashPassword(rawStaffPasscode));
  }

  if (typeof req.body?.allowSensitiveUserEdits === 'boolean') {
    upsertAdminSetting(
      'staff_allow_sensitive_user_edits',
      req.body.allowSensitiveUserEdits ? 'true' : 'false'
    );
  }

  const storedStaffHash = getStoredStaffHash();
  res.json({
    staffConfigured: Boolean(envStaffPass || storedStaffHash),
    staffUsesEnvPasscode: Boolean(envStaffPass),
    allowSensitiveUserEdits: getStaffAllowSensitiveEdits(),
  });
});

// User Management: list & search all users (accessible to Full Admin & Staff)
adminRouter.get('/users', requireAdminOrStaff, (req: AdminRequest, res) => {
  const q = cleanText(req.query.q, 120).toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const searchByRaw = cleanText(req.query.searchBy, 20).toLowerCase();
  const searchBy =
    searchByRaw === 'email' || searchByRaw === 'phone' || searchByRaw === 'name'
      ? searchByRaw
      : 'all';
  const rows = db
    .prepare(
      `SELECT
        u.id, u.name, u.email, u.phone, u.default_payment_method,
        u.vip_level, u.credit_score, u.balance, u.account_status, u.firebase_uid, u.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
        (SELECT COUNT(*) FROM addresses a WHERE a.user_id = u.id) AS address_count,
        (SELECT COUNT(*) FROM wishlist_items w WHERE w.user_id = u.id) AS wishlist_count
      FROM users u
      ORDER BY u.created_at DESC`
    )
    .all() as Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
    default_payment_method: string;
    vip_level: string;
    credit_score: number;
    balance: number;
    account_status: string;
    firebase_uid: string | null;
    created_at: string;
    order_count: number;
    address_count: number;
    wishlist_count: number;
  }>;

  const users = rows
    .filter((r) => {
      if (!q) return true;
      const visiblePhone = r.phone.startsWith('fb:') ? '' : r.phone;
      const phoneMatches =
        visiblePhone.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && visiblePhone.replace(/\D/g, '').includes(qDigits));
      const emailMatches = (r.email ?? '').toLowerCase().includes(q);
      const nameMatches = r.name.toLowerCase().includes(q);

      if (searchBy === 'email') return emailMatches;
      if (searchBy === 'phone') return phoneMatches;
      if (searchBy === 'name') return nameMatches;

      return (
        nameMatches ||
        emailMatches ||
        phoneMatches ||
        (r.vip_level ?? '').toLowerCase().includes(q) ||
        (r.account_status ?? 'active').toLowerCase().includes(q)
      );
    })
    .map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone.startsWith('fb:') ? '' : r.phone,
      defaultPaymentMethod: r.default_payment_method,
      vipLevel: r.vip_level ?? 'VIP 1',
      creditScore: typeof r.credit_score === 'number' ? r.credit_score : 100,
      balance: typeof r.balance === 'number' ? r.balance : 0,
      accountStatus: (r.account_status === 'frozen' ? 'frozen' : 'active') as
        | 'active'
        | 'frozen',
      firebaseUid: r.firebase_uid ?? null,
      createdAt: r.created_at,
      orderCount: r.order_count,
      addressCount: r.address_count,
      wishlistCount: r.wishlist_count,
    }));

  res.json({
    users,
    role: req.adminRole ?? 'admin',
    staffPermissions: {
      allowSensitiveUserEdits: getStaffAllowSensitiveEdits(),
    },
  });
});

// User Management: update user detail (accessible to Full Admin & Staff, respecting Staff permissions)
adminRouter.patch('/users/:id', requireAdminOrStaff, (req: AdminRequest, res) => {
  const userId = cleanText(req.params.id, 64);
  const existing = db
    .prepare(
      `SELECT id, name, email, phone, default_payment_method, vip_level, credit_score, balance, account_status, firebase_uid, created_at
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
        firebase_uid: string | null;
        created_at: string;
      }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const name =
    req.body?.name !== undefined ? cleanText(req.body.name, 80) : existing.name;
  const email =
    req.body?.email !== undefined
      ? cleanText(req.body.email, 120).toLowerCase()
      : existing.email;
  let phone = existing.phone;
  if (req.body?.phone !== undefined) {
    const rawPhone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
    if (!rawPhone && existing.phone.startsWith('fb:')) {
      phone = existing.phone;
    } else {
      const normalized = normalizeIndianPhone(rawPhone);
      if (!normalized) {
        res.status(400).json({
          error: 'Please provide a valid 10-digit Indian mobile number (starting with 6-9).',
        });
        return;
      }
      phone = normalized;
    }
  }
  const vipLevel =
    req.body?.vipLevel !== undefined
      ? cleanText(req.body.vipLevel, 24)
      : existing.vip_level;
  const defaultPaymentMethod =
    req.body?.defaultPaymentMethod !== undefined
      ? cleanText(req.body.defaultPaymentMethod, 40)
      : existing.default_payment_method;

  const existingStatus: 'active' | 'frozen' =
    existing.account_status === 'frozen' ? 'frozen' : 'active';
  const rawStatus =
    req.body?.accountStatus !== undefined
      ? cleanText(req.body.accountStatus, 16).toLowerCase()
      : existingStatus;
  if (rawStatus !== 'active' && rawStatus !== 'frozen') {
    res.status(400).json({ error: 'Account status must be "active" or "frozen".' });
    return;
  }
  const accountStatus: 'active' | 'frozen' = rawStatus;

  const creditScore =
    req.body?.creditScore !== undefined
      ? Number(req.body.creditScore)
      : existing.credit_score;

  let nextBalance = existing.balance;
  if (
    req.body?.balanceAction !== undefined ||
    req.body?.balanceAmount !== undefined
  ) {
    const action =
      req.body?.balanceAction === 'deduct'
        ? 'deduct'
        : req.body?.balanceAction === 'add'
          ? 'add'
          : null;
    if (!action) {
      res.status(400).json({ error: 'Balance action must be "add" or "deduct".' });
      return;
    }
    const rawAmount = req.body?.balanceAmount;
    const amount =
      rawAmount === undefined || rawAmount === null || rawAmount === ''
        ? 0
        : Number(rawAmount);
    if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) {
      res.status(400).json({ error: 'Balance amount must be 0 or greater.' });
      return;
    }
    nextBalance =
      action === 'deduct' ? existing.balance - amount : existing.balance + amount;
    nextBalance = Math.round(nextBalance * 100) / 100;
    if (nextBalance < -10000000 || nextBalance > 10000000) {
      res.status(400).json({ error: 'Resulting balance exceeds allowed limit.' });
      return;
    }
  } else if (req.body?.balance !== undefined) {
    const directBalance = Number(req.body.balance);
    if (!Number.isFinite(directBalance) || directBalance < -10000000 || directBalance > 10000000) {
      res.status(400).json({ error: 'Balance must be within allowed bounds.' });
      return;
    }
    nextBalance = Math.round(directBalance * 100) / 100;
  }

  const newPassword =
    typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  if (name.length < 2) {
    res.status(400).json({ error: 'Username must be at least 2 characters.' });
    return;
  }
  if (!vipLevel) {
    res.status(400).json({ error: 'VIP level cannot be empty.' });
    return;
  }
  if (!Number.isInteger(creditScore) || creditScore < 0 || creditScore > 100) {
    res.status(400).json({ error: 'Credit score must be a whole number from 0 to 100.' });
    return;
  }
  if (
    req.body?.defaultPaymentMethod !== undefined &&
    !ALLOWED_PAYMENT_METHODS.has(defaultPaymentMethod)
  ) {
    res.status(400).json({ error: 'Unsupported default payment method.' });
    return;
  }
  if (newPassword && (newPassword.length < 6 || newPassword.length > 128)) {
    res.status(400).json({ error: 'New password must be 6–128 characters.' });
    return;
  }

  if (req.adminRole === 'staff' && !getStaffAllowSensitiveEdits()) {
    const statusChanged = accountStatus !== existingStatus;
    const balanceChanged = nextBalance !== existing.balance;
    const passwordResetRequested = Boolean(newPassword);
    if (statusChanged || balanceChanged || passwordResetRequested) {
      res.status(403).json({
        error:
          'Staff access is limited to basic profile details. Balance, freeze status, and password resets require Full Admin access.',
      });
      return;
    }
  }

  const phoneOwner = db
    .prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
    .get(phone, userId);
  if (phoneOwner) {
    res.status(409).json({ error: 'Another user already uses that phone number.' });
    return;
  }

  if (newPassword) {
    const newHash = hashPassword(newPassword);
    db.prepare(
      `UPDATE users
       SET name = ?, email = ?, phone = ?, vip_level = ?, credit_score = ?, balance = ?, account_status = ?, default_payment_method = ?, password_hash = ?
       WHERE id = ?`
    ).run(
      name,
      email,
      phone,
      vipLevel,
      creditScore,
      nextBalance,
      accountStatus,
      defaultPaymentMethod,
      newHash,
      userId
    );
  } else {
    db.prepare(
      `UPDATE users
       SET name = ?, email = ?, phone = ?, vip_level = ?, credit_score = ?, balance = ?, account_status = ?, default_payment_method = ?
       WHERE id = ?`
    ).run(
      name,
      email,
      phone,
      vipLevel,
      creditScore,
      nextBalance,
      accountStatus,
      defaultPaymentMethod,
      userId
    );
  }

  const depositedAmount = Math.round((nextBalance - existing.balance) * 100) / 100;
  if (depositedAmount > 0) {
    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(
      crypto.randomUUID(),
      userId,
      'Deposit Payment Received',
      `₹${depositedAmount.toLocaleString('en-IN')} has been deposited to your KalaKart balance.`,
      new Date().toISOString()
    );
  }

  const counts = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM orders WHERE user_id = ?) AS order_count,
        (SELECT COUNT(*) FROM addresses WHERE user_id = ?) AS address_count,
        (SELECT COUNT(*) FROM wishlist_items WHERE user_id = ?) AS wishlist_count`
    )
    .get(userId, userId, userId) as {
    order_count: number;
    address_count: number;
    wishlist_count: number;
  };

  res.json({
    user: {
      id: userId,
      name,
      email,
      phone: phone.startsWith('fb:') ? '' : phone,
      defaultPaymentMethod,
      vipLevel,
      creditScore,
      balance: nextBalance,
      accountStatus,
      firebaseUid: existing.firebase_uid ?? null,
      createdAt: existing.created_at,
      orderCount: counts.order_count,
      addressCount: counts.address_count,
      wishlistCount: counts.wishlist_count,
    },
  });
});

// All product, image upload, address, and tracking photo routes below require Full Admin access
adminRouter.use(requireAdmin);

// Product Management: list all products
adminRouter.get('/products', (_req, res) => {
  res.json({ products: listAllProductsFromDb() });
});

// Product Management: upload & store product image file on backend
adminRouter.post(
  '/products/upload-image',
  adminUploadLimiter,
  express.json({ limit: '5mb' }),
  (req, res) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
    const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(
      dataUrl
    );
    if (!match) {
      res.status(400).json({
        error: 'Please upload a valid PNG, JPG, WebP, or GIF image file.',
      });
      return;
    }

    const mime = match[1].toLowerCase();
    const ext = IMAGE_MIME_EXT[mime];
    if (!ext) {
      res.status(400).json({ error: 'Unsupported image file format.' });
      return;
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'Image file must be under 3 MB.' });
      return;
    }

    if (!matchesImageMagicBytes(buffer, ext)) {
      res.status(400).json({ error: 'Uploaded file does not match a valid image header.' });
      return;
    }

    const safeFilename = `prod-${crypto.randomUUID()}.${ext}`;
    const resolvedUploadsDir = path.resolve(uploadsDir);
    const targetPath = path.resolve(resolvedUploadsDir, safeFilename);
    if (!targetPath.startsWith(resolvedUploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ imageUrl: `/uploads/${safeFilename}` });
  }
);

// Product Management: add new product
adminRouter.post('/products', (req, res) => {
  const code = cleanText(req.body?.code, 24).toUpperCase();
  const title = cleanText(req.body?.title, 100);
  const category = cleanText(req.body?.category, 40) as CategoryId;
  const price = Number(req.body?.price);
  const rawOriginal =
    req.body?.originalPrice !== undefined && req.body?.originalPrice !== '' && req.body?.originalPrice !== null
      ? Number(req.body.originalPrice)
      : null;
  const discountLabel = cleanText(req.body?.discountLabel, 24) || null;
  const artisan = cleanText(req.body?.artisan, 100);
  const origin = cleanText(req.body?.origin, 100);
  const description = cleanText(req.body?.description, 600);
  const materials = cleanText(req.body?.materials, 240);
  const dimensions = cleanText(req.body?.dimensions, 120);
  const wishlistOnly =
    req.body?.wishlistOnly !== undefined ? Boolean(req.body.wishlistOnly) : true;
  const featured = wishlistOnly ? false : Boolean(req.body?.featured);
  const image = cleanText(req.body?.image, 300);
  const svgKeyRaw = cleanText(req.body?.svgKey, 30) as SvgArtKey;

  if (code.length < 2) {
    res.status(400).json({ error: 'Product code is required (e.g., KK-110).' });
    return;
  }
  if (title.length < 2) {
    res.status(400).json({ error: 'Product title must be at least 2 characters.' });
    return;
  }
  if (!ALLOWED_CATEGORIES.has(category)) {
    res.status(400).json({ error: 'Please select a valid product category.' });
    return;
  }
  if (!Number.isInteger(price) || price <= 0 || price > 1000000) {
    res.status(400).json({ error: 'Price must be a positive whole rupee amount.' });
    return;
  }
  if (rawOriginal !== null && (!Number.isInteger(rawOriginal) || rawOriginal < price)) {
    res.status(400).json({
      error: 'Original price must be a whole number greater than or equal to sale price.',
    });
    return;
  }
  if (!artisan || !origin || !description) {
    res.status(400).json({
      error: 'Artisan guild, origin region, and product description are required.',
    });
    return;
  }
  if (!isSafeImagePath(image)) {
    res.status(400).json({
      error: 'Image must be a local /src/assets/images/ path or https:// URL.',
    });
    return;
  }

  const dupCode = db.prepare('SELECT id FROM products WHERE code = ?').get(code);
  if (dupCode) {
    res.status(409).json({ error: `Product code ${code} already exists.` });
    return;
  }

  const slugBase = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const id = `${slugBase || 'craft'}-${crypto.randomInt(100, 999)}`;
  const categoryInfo = CATEGORIES.find((c) => c.id === category);
  const resolvedImage = image || (!svgKeyRaw ? categoryInfo?.image ?? null : null);
  const resolvedSvgKey =
    svgKeyRaw && ALLOWED_SVG_KEYS.has(svgKeyRaw)
      ? svgKeyRaw
      : !resolvedImage
        ? categoryInfo?.svgKey ?? 'others'
        : null;

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO products (
      id, code, title, category, price, original_price, discount_label,
      rating, review_count, artisan, origin, description, materials,
      dimensions, featured, wishlist_only, image, svg_key, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 4.8, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    code,
    title,
    category,
    price,
    rawOriginal,
    discountLabel,
    artisan,
    origin,
    description,
    materials || 'Handcrafted natural regional materials',
    dimensions || 'Standard artisan edition',
    featured ? 1 : 0,
    wishlistOnly ? 1 : 0,
    resolvedImage,
    resolvedSvgKey,
    now,
    now
  );

  const created = getProductFromDb(id);
  res.status(201).json({ product: created });
});

// Product Management: edit product detail
adminRouter.patch('/products/:id', (req, res) => {
  const productId = cleanText(req.params.id, 80);
  const existing = db
    .prepare('SELECT * FROM products WHERE id = ?')
    .get(productId) as ProductDbRow | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const code =
    req.body?.code !== undefined
      ? cleanText(req.body.code, 24).toUpperCase()
      : existing.code;
  const title =
    req.body?.title !== undefined ? cleanText(req.body.title, 100) : existing.title;
  const category = (
    req.body?.category !== undefined
      ? cleanText(req.body.category, 40)
      : existing.category
  ) as CategoryId;
  const price =
    req.body?.price !== undefined ? Number(req.body.price) : existing.price;

  let originalPrice = existing.original_price;
  if (req.body?.originalPrice !== undefined) {
    originalPrice =
      req.body.originalPrice === '' || req.body.originalPrice === null
        ? null
        : Number(req.body.originalPrice);
  }

  const discountLabel =
    req.body?.discountLabel !== undefined
      ? cleanText(req.body.discountLabel, 24) || null
      : existing.discount_label;
  const artisan =
    req.body?.artisan !== undefined ? cleanText(req.body.artisan, 100) : existing.artisan;
  const origin =
    req.body?.origin !== undefined ? cleanText(req.body.origin, 100) : existing.origin;
  const description =
    req.body?.description !== undefined
      ? cleanText(req.body.description, 600)
      : existing.description;
  const materials =
    req.body?.materials !== undefined
      ? cleanText(req.body.materials, 240)
      : existing.materials;
  const dimensions =
    req.body?.dimensions !== undefined
      ? cleanText(req.body.dimensions, 120)
      : existing.dimensions;
  const wishlistOnly =
    req.body?.wishlistOnly !== undefined
      ? Boolean(req.body.wishlistOnly)
      : Boolean(existing.wishlist_only);
  const featured = wishlistOnly
    ? false
    : req.body?.featured !== undefined
      ? Boolean(req.body.featured)
      : Boolean(existing.featured);
  const image =
    req.body?.image !== undefined
      ? cleanText(req.body.image, 300) || null
      : existing.image;

  if (code.length < 2 || title.length < 2) {
    res.status(400).json({ error: 'Product code and title are required.' });
    return;
  }
  if (!ALLOWED_CATEGORIES.has(category)) {
    res.status(400).json({ error: 'Invalid category.' });
    return;
  }
  if (!Number.isInteger(price) || price <= 0 || price > 1000000) {
    res.status(400).json({ error: 'Price must be a positive whole rupee amount.' });
    return;
  }
  if (originalPrice !== null && (!Number.isInteger(originalPrice) || originalPrice < price)) {
    res.status(400).json({
      error: 'Original price must be greater than or equal to the current price.',
    });
    return;
  }
  if (image && !isSafeImagePath(image)) {
    res.status(400).json({
      error: 'Image must be a local /src/assets/images/ path or https:// URL.',
    });
    return;
  }

  const dupCode = db
    .prepare('SELECT id FROM products WHERE code = ? AND id != ?')
    .get(code, productId);
  if (dupCode) {
    res.status(409).json({ error: `Another product already uses code ${code}.` });
    return;
  }

  db.prepare(
    `UPDATE products
     SET code = ?, title = ?, category = ?, price = ?, original_price = ?,
         discount_label = ?, artisan = ?, origin = ?, description = ?,
         materials = ?, dimensions = ?, featured = ?, wishlist_only = ?, image = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    code,
    title,
    category,
    price,
    originalPrice,
    discountLabel,
    artisan,
    origin,
    description,
    materials,
    dimensions,
    featured ? 1 : 0,
    wishlistOnly ? 1 : 0,
    image,
    new Date().toISOString(),
    productId
  );

  res.json({ product: getProductFromDb(productId) });
});

// Address Management: search user addresses across all accounts
adminRouter.get('/addresses', (req, res) => {
  const q = cleanText(req.query.q, 120).toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const searchByRaw = cleanText(req.query.searchBy, 20).toLowerCase();
  const searchBy =
    searchByRaw === 'email' || searchByRaw === 'phone' || searchByRaw === 'name'
      ? searchByRaw
      : 'all';
  const rows = db
    .prepare(
      `SELECT
        a.id, a.user_id, a.label, a.recipient_name, a.street, a.city, a.postal_code, a.phone, a.delivery_id, a.is_default,
        u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
        (SELECT tp.tracking_code FROM tracking_photos tp WHERE tp.address_id = a.id ORDER BY tp.captured_at DESC LIMIT 1) AS address_tracking_code,
        (SELECT o.tracking_code FROM orders o WHERE o.user_id = a.user_id ORDER BY o.created_at DESC LIMIT 1) AS latest_tracking_code,
        (SELECT o.status FROM orders o WHERE o.user_id = a.user_id ORDER BY o.created_at DESC LIMIT 1) AS latest_order_status
      FROM addresses a
      INNER JOIN users u ON u.id = a.user_id
      ORDER BY a.created_at DESC`
    )
    .all() as Array<{
    id: string;
    user_id: string;
    label: string;
    recipient_name: string;
    street: string;
    city: string;
    postal_code: string;
    phone: string;
    delivery_id: string;
    is_default: number;
    user_name: string;
    user_email: string;
    user_phone: string;
    address_tracking_code: string | null;
    latest_tracking_code: string | null;
    latest_order_status: string | null;
  }>;

  const addresses = rows
    .filter((r) => {
      if (!q) return true;
      const visibleUserPhone = r.user_phone.startsWith('fb:') ? '' : r.user_phone;
      const phoneMatches =
        visibleUserPhone.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        (qDigits.length >= 3 &&
          (visibleUserPhone.replace(/\D/g, '').includes(qDigits) ||
            r.phone.replace(/\D/g, '').includes(qDigits)));
      const emailMatches = (r.user_email ?? '').toLowerCase().includes(q);
      const nameMatches =
        r.user_name.toLowerCase().includes(q) || r.recipient_name.toLowerCase().includes(q);
      const deliveryIdMatches = (r.delivery_id ?? '').toLowerCase().includes(q);

      if (searchBy === 'email') return emailMatches;
      if (searchBy === 'phone') return phoneMatches;
      if (searchBy === 'name') return nameMatches;

      return (
        deliveryIdMatches ||
        phoneMatches ||
        emailMatches ||
        nameMatches ||
        r.street.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        r.postal_code.toLowerCase().includes(q) ||
        r.label.toLowerCase().includes(q)
      );
    })
    .map((r) => ({
      id: r.id,
      userId: r.user_id,
      label: r.label,
      recipientName: r.recipient_name,
      street: r.street,
      city: r.city,
      postalCode: r.postal_code,
      phone: r.phone,
      deliveryId: r.delivery_id || undefined,
      isDefault: Boolean(r.is_default),
      userName: r.user_name,
      userEmail: r.user_email,
      userPhone: r.user_phone.startsWith('fb:') ? '' : r.user_phone,
      latestTrackingCode: r.address_tracking_code || r.delivery_id || r.latest_tracking_code || null,
      latestOrderStatus: r.latest_order_status,
    }));

  res.json({ addresses });
});

// List generated delivery tracking point photos
adminRouter.get('/tracking-photos', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT
        tp.id, tp.address_id, tp.user_id, tp.tracking_code, tp.checkpoint_stage,
        tp.company_origin, tp.hub_location, tp.courier_name, tp.product_title, tp.photo_url, tp.captured_at,
        a.recipient_name, a.phone AS address_phone, u.phone AS user_phone, a.street, a.city, a.postal_code
      FROM tracking_photos tp
      INNER JOIN addresses a ON a.id = tp.address_id
      INNER JOIN users u ON u.id = tp.user_id
      ORDER BY tp.captured_at DESC
      LIMIT 30`
    )
    .all() as Array<{
    id: string;
    address_id: string;
    user_id: string;
    tracking_code: string;
    checkpoint_stage: string;
    company_origin: string;
    hub_location: string;
    courier_name: string;
    product_title: string;
    photo_url: string;
    captured_at: string;
    recipient_name: string;
    address_phone: string;
    user_phone: string;
    street: string;
    city: string;
    postal_code: string;
  }>;

  res.json({
    photos: rows.map((r) => ({
      id: r.id,
      addressId: r.address_id,
      userId: r.user_id,
      trackingCode: r.tracking_code,
      checkpointStage: r.checkpoint_stage,
      companyOrigin: r.company_origin || 'Company Storage (Jaipur)',
      hubLocation: r.hub_location,
      courierName: r.courier_name,
      productTitle: r.product_title,
      photoUrl: r.photo_url,
      capturedAt: r.captured_at,
      recipientName: r.recipient_name,
      recipientPhone: r.address_phone || r.user_phone || '',
      street: r.street,
      city: r.city,
      postalCode: r.postal_code,
    })),
  });
});

// Generate India navigation route map photo from company origin to user address
adminRouter.post('/addresses/:id/tracking-photo', (req, res) => {
  const addressId = cleanText(req.params.id, 64);
  const addr = db
    .prepare(
      `SELECT a.id, a.user_id, a.recipient_name, a.phone AS address_phone, u.phone AS user_phone,
              a.street, a.city, a.postal_code, a.delivery_id,
              (SELECT o.tracking_code FROM orders o WHERE o.user_id = a.user_id ORDER BY o.created_at DESC LIMIT 1) AS latest_tracking_code
       FROM addresses a
       INNER JOIN users u ON u.id = a.user_id
       WHERE a.id = ?`
    )
    .get(addressId) as
    | {
        id: string;
        user_id: string;
        recipient_name: string;
        address_phone: string;
        user_phone: string;
        street: string;
        city: string;
        postal_code: string;
        delivery_id: string;
        latest_tracking_code: string | null;
      }
    | undefined;

  if (!addr) {
    res.status(404).json({ error: 'User address not found.' });
    return;
  }

  const stageInput = cleanText(req.body?.checkpointStage, 64);
  const checkpointStage = CHECKPOINT_STAGE_PHOTOS[stageInput]
    ? stageInput
    : 'Start delivery';

  const companyOrigin = 'Company Storage (Jaipur)';
  const trackingCode =
    cleanText(req.body?.trackingCode, 32) ||
    addr.delivery_id ||
    addr.latest_tracking_code ||
    `KK-${crypto.randomInt(1000000, 9999999)}`;

  if (!addr.delivery_id && trackingCode) {
    db.prepare('UPDATE addresses SET delivery_id = ? WHERE id = ? AND user_id = ?').run(
      trackingCode,
      addr.id,
      addr.user_id
    );
  }

  const courierName = 'Kalakart';
  const productTitle = `Company Storage → ${addr.city} (${addr.postal_code})`;
  const recipientPhone = addr.address_phone || addr.user_phone || '';

  const hubLocation = `Company Storage → ${addr.street}, ${addr.city} - ${addr.postal_code}`;

  const id = crypto.randomUUID();
  const capturedAt = new Date().toISOString();
  const filename = `track-map-${id}.svg`;
  const resolvedUploadsDir = path.resolve(uploadsDir);
  const targetMapPath = path.resolve(resolvedUploadsDir, filename);

  if (!targetMapPath.startsWith(resolvedUploadsDir + path.sep)) {
    res.status(400).json({ error: 'Invalid tracking map file destination.' });
    return;
  }

  const svgMarkup = generateTrackingRouteMapSvg({
    trackingCode,
    checkpointStage,
    companyOrigin,
    hubLocation,
    courierName,
    productTitle,
    recipientName: addr.recipient_name,
    recipientPhone,
    street: addr.street,
    city: addr.city,
    postalCode: addr.postal_code,
    capturedAt,
  });

  fs.writeFileSync(targetMapPath, svgMarkup, 'utf8');
  const photoUrl = `/uploads/${filename}`;

  db.prepare(
    `INSERT INTO tracking_photos (
      id, address_id, user_id, tracking_code, checkpoint_stage, company_origin,
      hub_location, courier_name, product_title, photo_url, captured_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    addr.id,
    addr.user_id,
    trackingCode,
    checkpointStage,
    companyOrigin,
    hubLocation,
    courierName,
    productTitle,
    photoUrl,
    capturedAt
  );

  const syncedOrderStatus =
    checkpointStage === 'Arrive door step' || checkpointStage === 'Doorstep Delivered'
      ? 'Delivered'
      : checkpointStage === '10% delivery from company' ||
          checkpointStage === 'Middle way from company and user address' ||
          checkpointStage === 'Regional Transit Hub' ||
          checkpointStage === 'Out for Delivery'
        ? 'Shipped'
        : checkpointStage === 'Start delivery' || checkpointStage === 'Origin Dispatch Hub'
          ? 'Packed'
          : null;

  if (syncedOrderStatus) {
    db.prepare(
      `UPDATE orders SET status = ?
       WHERE user_id = ? AND (LOWER(TRIM(tracking_code)) = LOWER(?) OR LOWER(TRIM(tracking_code)) = LOWER(?))`
    ).run(syncedOrderStatus, addr.user_id, trackingCode, addr.delivery_id || trackingCode);
  }

  res.status(201).json({
    photo: {
      id,
      addressId: addr.id,
      userId: addr.user_id,
      trackingCode,
      checkpointStage,
      companyOrigin,
      hubLocation,
      courierName,
      productTitle,
      photoUrl,
      capturedAt,
      recipientName: addr.recipient_name,
      recipientPhone,
      street: addr.street,
      city: addr.city,
      postalCode: addr.postal_code,
    },
  });
});

function mapAdminCommissionHistory(userId: string, singleId?: string) {
  const rows = (
    singleId
      ? db
          .prepare('SELECT * FROM commission_orders WHERE user_id = ? AND id = ?')
          .all(userId, singleId)
      : db
          .prepare('SELECT * FROM commission_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
          .all(userId)
  ) as Array<{
    id: string;
    user_id: string;
    package_id: string;
    package_title: string;
    commission_percent: number;
    subtotal: number;
    commission_earned: number;
    item_count: number;
    outcome?: string;
    created_at: string;
  }>;

  return rows.map((row) => {
    const items = db
      .prepare(
        `SELECT product_id, product_code, product_title, unit_price, quantity
         FROM commission_order_items WHERE commission_order_id = ?`
      )
      .all(row.id) as Array<{
      product_id: string;
      product_code: string;
      product_title: string;
      unit_price: number;
      quantity: number;
    }>;

    return {
      id: row.id,
      packageId: row.package_id,
      packageTitle: row.package_title,
      commissionPercent: row.commission_percent,
      subtotal: row.subtotal,
      commissionEarned: row.commission_earned,
      itemCount: row.item_count,
      createdAt: row.created_at,
      items: items.map((item) => {
        const product = getProductFromDb(item.product_id);
        return {
          productId: item.product_id,
          code: item.product_code,
          title: item.product_title,
          unitPrice: item.unit_price,
          quantity: item.quantity,
          image: product?.image,
          svgKey: product?.svgKey,
        };
      }),
    };
  });
}

function getAdminUserRecordById(userId: string) {
  const row = db
    .prepare(
      `SELECT
        u.id, u.name, u.email, u.phone, u.default_payment_method,
        u.vip_level, u.credit_score, u.balance, u.account_status, u.firebase_uid, u.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
        (SELECT COUNT(*) FROM addresses a WHERE a.user_id = u.id) AS address_count,
        (SELECT COUNT(*) FROM wishlist_items w WHERE w.user_id = u.id) AS wishlist_count
      FROM users u
      WHERE u.id = ?`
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
        firebase_uid: string | null;
        created_at: string;
        order_count: number;
        address_count: number;
        wishlist_count: number;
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
    accountStatus: (row.account_status === 'frozen' ? 'frozen' : 'active') as
      | 'active'
      | 'frozen',
    firebaseUid: row.firebase_uid ?? null,
    createdAt: row.created_at,
    orderCount: row.order_count,
    addressCount: row.address_count,
    wishlistCount: row.wishlist_count,
  };
}

// Cart Order Management: search user by phone number or gmail and list cart order history
adminRouter.get('/cart-orders', (req, res) => {
  const q = cleanText(req.query.q, 120).toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const searchByRaw = cleanText(req.query.searchBy, 20).toLowerCase();
  const searchBy =
    searchByRaw === 'email' || searchByRaw === 'phone' ? searchByRaw : 'all';

  const userRows = db
    .prepare(
      `SELECT
        u.id, u.name, u.email, u.phone, u.default_payment_method,
        u.vip_level, u.credit_score, u.balance, u.account_status, u.firebase_uid, u.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
        (SELECT COUNT(*) FROM addresses a WHERE a.user_id = u.id) AS address_count,
        (SELECT COUNT(*) FROM wishlist_items w WHERE w.user_id = u.id) AS wishlist_count
      FROM users u
      ORDER BY u.created_at DESC`
    )
    .all() as Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
    default_payment_method: string;
    vip_level: string;
    credit_score: number;
    balance: number;
    account_status: string;
    firebase_uid: string | null;
    created_at: string;
    order_count: number;
    address_count: number;
    wishlist_count: number;
  }>;

  const matched = userRows
    .filter((r) => {
      if (!q) return true;
      const visiblePhone = r.phone.startsWith('fb:') ? '' : r.phone;
      const phoneMatches =
        visiblePhone.toLowerCase().includes(q) ||
        (qDigits.length >= 3 && visiblePhone.replace(/\D/g, '').includes(qDigits));
      const emailMatches = (r.email ?? '').toLowerCase().includes(q);
      const nameMatches = r.name.toLowerCase().includes(q);

      if (searchBy === 'email') return emailMatches;
      if (searchBy === 'phone') return phoneMatches;
      return phoneMatches || emailMatches || nameMatches;
    })
    .map((r) => {
      const cartRows = db
        .prepare('SELECT product_id, quantity FROM cart_items WHERE user_id = ? ORDER BY updated_at ASC')
        .all(r.id) as Array<{ product_id: string; quantity: number }>;

      const cartItems = cartRows
        .map((ci) => {
          const product = getProductFromDb(ci.product_id);
          if (!product || ci.quantity <= 0) return null;
          return {
            productId: product.id,
            code: product.code,
            title: product.title,
            price: product.price,
            quantity: ci.quantity,
            image: product.image,
            svgKey: product.svgKey,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const history = mapAdminCommissionHistory(r.id);

      return {
        user: {
          id: r.id,
          name: r.name,
          email: r.email,
          phone: r.phone.startsWith('fb:') ? '' : r.phone,
          defaultPaymentMethod: r.default_payment_method,
          vipLevel: r.vip_level ?? 'VIP 1',
          creditScore: typeof r.credit_score === 'number' ? r.credit_score : 100,
          balance: typeof r.balance === 'number' ? r.balance : 0,
          accountStatus: (r.account_status === 'frozen' ? 'frozen' : 'active') as
            | 'active'
            | 'frozen',
          firebaseUid: r.firebase_uid ?? null,
          createdAt: r.created_at,
          orderCount: r.order_count,
          addressCount: r.address_count,
          wishlistCount: r.wishlist_count,
        },
        cartItems,
        history,
      };
    })
    .sort((a, b) => {
      const aActivity = a.history.length > 0 || a.cartItems.length > 0 ? 1 : 0;
      const bActivity = b.history.length > 0 || b.cartItems.length > 0 ? 1 : 0;
      if (aActivity !== bActivity) return bActivity - aActivity;
      const aLatest = a.history[0]?.createdAt ?? a.user.createdAt;
      const bLatest = b.history[0]?.createdAt ?? b.user.createdAt;
      return bLatest.localeCompare(aLatest);
    });

  res.json({ users: matched });
});

// Cart Order Management: add or reduce product order quantity in an existing user history record (no money/commission changes)
adminRouter.patch('/cart-orders/history/:historyId/adjust', (req, res) => {
  const historyId = cleanText(req.params.historyId, 80);
  const action =
    req.body?.action === 'reduce'
      ? 'reduce'
      : req.body?.action === 'add'
        ? 'add'
        : null;
  const quantity = Number(req.body?.quantity);
  const requestedProductId = cleanText(req.body?.productId, 80);

  if (!action) {
    res.status(400).json({ error: 'Action must be "add" or "reduce".' });
    return;
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    res.status(400).json({
      error: 'Product order quantity must be a whole number from 1 to 100.',
    });
    return;
  }

  const existing = db
    .prepare(
      `SELECT id, user_id, item_count
       FROM commission_orders WHERE id = ?`
    )
    .get(historyId) as
    | {
        id: string;
        user_id: string;
        item_count: number;
      }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'User cart order history entry not found.' });
    return;
  }

  const userRow = db
    .prepare('SELECT id FROM users WHERE id = ?')
    .get(existing.user_id) as { id: string } | undefined;

  if (!userRow) {
    res.status(404).json({ error: 'Owning user not found.' });
    return;
  }

  const itemRows = db
    .prepare(
      `SELECT id, product_id, product_code, product_title, unit_price, quantity
       FROM commission_order_items
       WHERE commission_order_id = ?
       ORDER BY rowid ASC`
    )
    .all(historyId) as Array<{
    id: string;
    product_id: string;
    product_code: string;
    product_title: string;
    unit_price: number;
    quantity: number;
  }>;

  let notificationProductTitle = 'Product order';

  if (itemRows.length === 0) {
    const nextItemCount =
      action === 'reduce' ? existing.item_count - quantity : existing.item_count + quantity;
    if (nextItemCount < 1) {
      res.status(400).json({
        error: 'Product order quantity cannot be reduced below 1.',
      });
      return;
    }
    if (nextItemCount > 100) {
      res.status(400).json({
        error: 'Total product order quantity cannot exceed 100 per order.',
      });
      return;
    }

    db.exec('BEGIN;');
    try {
      db.prepare('UPDATE commission_orders SET item_count = ? WHERE id = ?').run(
        nextItemCount,
        historyId
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  } else {
    const currentOrderTotal = itemRows.reduce((sum, item) => sum + item.quantity, 0);
    const targetItem = requestedProductId
      ? itemRows.find((item) => item.product_id === requestedProductId)
      : itemRows[0];

    if (!targetItem) {
      if (action === 'reduce') {
        res.status(404).json({ error: 'Selected product was not found in this order.' });
        return;
      }

      const catalogProduct = getProductFromDb(requestedProductId);
      if (!catalogProduct) {
        res.status(404).json({ error: 'Selected product was not found.' });
        return;
      }
      const nextOrderTotal = currentOrderTotal + quantity;
      if (nextOrderTotal > 100) {
        res.status(400).json({
          error: 'Total product order quantity cannot exceed 100 per order.',
        });
        return;
      }

      notificationProductTitle = catalogProduct.title;
      db.exec('BEGIN;');
      try {
        db.prepare(
          `INSERT INTO commission_order_items (
            id, commission_order_id, product_id, product_code, product_title, unit_price, quantity
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          historyId,
          catalogProduct.id,
          catalogProduct.code,
          catalogProduct.title,
          catalogProduct.price,
          quantity
        );
        db.prepare('UPDATE commission_orders SET item_count = ? WHERE id = ?').run(
          nextOrderTotal,
          historyId
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    } else {
      notificationProductTitle = targetItem.product_title;

      if (action === 'add') {
        const nextItemQty = targetItem.quantity + quantity;
        const nextOrderTotal = currentOrderTotal + quantity;
        if (nextOrderTotal > 100) {
          res.status(400).json({
            error: 'Total product order quantity cannot exceed 100 per order.',
          });
          return;
        }

        db.exec('BEGIN;');
        try {
          db.prepare('UPDATE commission_order_items SET quantity = ? WHERE id = ?').run(
            nextItemQty,
            targetItem.id
          );
          db.prepare('UPDATE commission_orders SET item_count = ? WHERE id = ?').run(
            nextOrderTotal,
            historyId
          );
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
      } else {
        const nextItemQty = targetItem.quantity - quantity;
        if (itemRows.length === 1) {
          if (nextItemQty < 1) {
            res.status(400).json({
              error: 'Product order quantity cannot be reduced below 1.',
            });
            return;
          }
        } else if (nextItemQty < 0) {
          res.status(400).json({
            error: 'Cannot reduce more than the current product order quantity.',
          });
          return;
        }

        const nextOrderTotal = currentOrderTotal - quantity;
        if (nextOrderTotal < 1) {
          res.status(400).json({
            error: 'Order must keep at least 1 product item.',
          });
          return;
        }

        db.exec('BEGIN;');
        try {
          if (nextItemQty === 0) {
            db.prepare('DELETE FROM commission_order_items WHERE id = ?').run(targetItem.id);
          } else {
            db.prepare('UPDATE commission_order_items SET quantity = ? WHERE id = ?').run(
              nextItemQty,
              targetItem.id
            );
          }
          db.prepare('UPDATE commission_orders SET item_count = ? WHERE id = ?').run(
            nextOrderTotal,
            historyId
          );
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
      }
    }
  }

  const historyEntry = mapAdminCommissionHistory(existing.user_id, historyId)[0];
  const updatedUser = getAdminUserRecordById(existing.user_id);

  res.json({
    historyEntry,
    user: updatedUser,
  });
});

// Cart Order Management: add a new product order entry directly to a user's history (no money/commission changes)
adminRouter.post('/cart-orders/user/:userId/history', (req, res) => {
  const userId = cleanText(req.params.userId, 64);
  const quantity = Number(req.body?.quantity);
  const requestedProductId = cleanText(req.body?.productId, 80);
  const packageInfo = getCommissionPackage(req.body?.packageId) ?? getCommissionPackage('pkg1')!;

  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
    res.status(400).json({
      error: 'Product order quantity must be a whole number from 1 to 100.',
    });
    return;
  }

  const userRow = db
    .prepare('SELECT id FROM users WHERE id = ?')
    .get(userId) as { id: string } | undefined;

  if (!userRow) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  let selectedProduct: Product | undefined;
  if (requestedProductId) {
    selectedProduct = getProductFromDb(requestedProductId);
    if (!selectedProduct) {
      res.status(404).json({ error: 'Selected product was not found.' });
      return;
    }
  } else {
    const firstCartRow = db
      .prepare('SELECT product_id FROM cart_items WHERE user_id = ? LIMIT 1')
      .get(userId) as { product_id: string } | undefined;
    selectedProduct =
      (firstCartRow ? getProductFromDb(firstCartRow.product_id) : undefined) ??
      listAllProductsFromDb()[0];
  }

  if (!selectedProduct) {
    res.status(400).json({ error: 'No catalog product available to add.' });
    return;
  }

  const historyId = `CM-${crypto.randomInt(100000, 999999)}-${Date.now().toString().slice(-4)}`;
  const now = new Date().toISOString();

  db.exec('BEGIN;');
  try {
    db.prepare(
      `INSERT INTO commission_orders (
        id, user_id, package_id, package_title, commission_percent,
        subtotal, commission_earned, item_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      historyId,
      userId,
      packageInfo.id,
      packageInfo.title,
      packageInfo.percent,
      0,
      0,
      quantity,
      now
    );

    db.prepare(
      `INSERT INTO commission_order_items (
        id, commission_order_id, product_id, product_code, product_title, unit_price, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      historyId,
      selectedProduct.id,
      selectedProduct.code,
      selectedProduct.title,
      selectedProduct.price,
      quantity
    );

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const historyEntry = mapAdminCommissionHistory(userId, historyId)[0];
  const updatedUser = getAdminUserRecordById(userId);

  res.status(201).json({
    historyEntry,
    user: updatedUser,
  });
});

const SAFE_UPLOAD_FILENAME_RE = /^(prod|logo)-[a-zA-Z0-9_-]{4,80}\.(png|jpg|jpeg|webp|gif)$/i;
const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

function readUploadedMediaAsset(filename: string): {
  mediaId: string;
  filename: string;
  contentType: string;
  dataUrl: string;
} | null {
  if (!SAFE_UPLOAD_FILENAME_RE.test(filename)) return null;
  const resolvedUploadsDir = path.resolve(uploadsDir);
  const fullPath = path.resolve(resolvedUploadsDir, filename);
  if (!fullPath.startsWith(resolvedUploadsDir + path.sep)) return null;
  if (!fs.existsSync(fullPath)) return null;

  const stat = fs.statSync(fullPath);
  if (!stat.isFile() || stat.size === 0 || stat.size > 3 * 1024 * 1024) return null;

  const ext = path.extname(filename).slice(1).toLowerCase();
  const contentType = EXT_TO_MIME[ext];
  if (!contentType) return null;

  const buf = fs.readFileSync(fullPath);
  if (!matchesImageMagicBytes(buf, ext === 'jpeg' ? 'jpg' : ext)) return null;

  const mediaId = filename.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const dataUrl = `data:${contentType};base64,${buf.toString('base64')}`;
  return { mediaId, filename, contentType, dataUrl };
}

function restoreUploadedMediaAsset(
  filename: string,
  dataUrl: string,
  overwrite = false
): boolean {
  if (!SAFE_UPLOAD_FILENAME_RE.test(filename)) return false;
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) return false;

  const mime = match[1].toLowerCase();
  const ext = IMAGE_MIME_EXT[mime];
  if (!ext) return false;

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) return false;
  if (!matchesImageMagicBytes(buffer, ext)) return false;

  const resolvedUploadsDir = path.resolve(uploadsDir);
  const targetPath = path.resolve(resolvedUploadsDir, filename);
  if (!targetPath.startsWith(resolvedUploadsDir + path.sep)) return false;

  if (!overwrite && fs.existsSync(targetPath)) return false;
  fs.writeFileSync(targetPath, buffer);
  return true;
}

// Export local SQLite records for full Cloud Firestore backup (Full Admin only)
adminRouter.get('/cloud/export', requireAdmin, (_req, res) => {
  const userRows = db
    .prepare(
      `SELECT id, name, email, phone, password_hash, default_payment_method,
              vip_level, credit_score, balance, account_status, firebase_uid, created_at
       FROM users
       ORDER BY created_at DESC`
    )
    .all() as Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
    password_hash: string;
    default_payment_method: string;
    vip_level: string;
    credit_score: number;
    balance: number;
    account_status: string;
    firebase_uid: string | null;
    created_at: string;
  }>;

  const phoneUsers = userRows.map((u) => ({
    userId: u.id,
    name: u.name,
    email: u.email ?? '',
    phone: u.phone,
    passwordHash: u.password_hash,
    defaultPaymentMethod: ALLOWED_PAYMENT_METHODS.has(u.default_payment_method)
      ? u.default_payment_method
      : 'UPI (Google Pay)',
    vipLevel: /^VIP [1-5]$/.test(u.vip_level ?? '') ? u.vip_level : 'VIP 1',
    creditScore: typeof u.credit_score === 'number' ? u.credit_score : 100,
    balance: typeof u.balance === 'number' ? Math.round(u.balance * 100) / 100 : 0,
    accountStatus: u.account_status === 'frozen' ? ('frozen' as const) : ('active' as const),
    firebaseUid: u.firebase_uid ?? '',
    createdAt: u.created_at,
  }));

  const addrRows = db
    .prepare(
      `SELECT a.id, a.user_id, a.delivery_id, a.label, a.recipient_name, a.street,
              a.city, a.postal_code, a.phone, a.is_default, a.created_at,
              u.firebase_uid
       FROM addresses a
       INNER JOIN users u ON u.id = a.user_id
       ORDER BY a.created_at DESC`
    )
    .all() as Array<{
    id: string;
    user_id: string;
    delivery_id: string;
    label: string;
    recipient_name: string;
    street: string;
    city: string;
    postal_code: string;
    phone: string;
    is_default: number;
    created_at: string;
    firebase_uid: string | null;
  }>;

  const addresses = addrRows.map((a) => ({
    id: a.id,
    ownerId: a.firebase_uid || a.user_id,
    userId: a.user_id,
    deliveryId: a.delivery_id || undefined,
    label: a.label,
    recipientName: a.recipient_name,
    street: a.street,
    city: a.city,
    postalCode: a.postal_code,
    phone: a.phone ?? '',
    isDefault: Boolean(a.is_default),
    createdAt: a.created_at,
  }));

  const historyRows = db
    .prepare(
      `SELECT co.id, co.user_id, co.package_id, co.package_title, co.commission_percent,
              co.subtotal, co.commission_earned, co.item_count, co.created_at,
              u.firebase_uid
       FROM commission_orders co
       INNER JOIN users u ON u.id = co.user_id
       ORDER BY co.created_at DESC
       LIMIT 200`
    )
    .all() as Array<{
    id: string;
    user_id: string;
    package_id: string;
    package_title: string;
    commission_percent: number;
    subtotal: number;
    commission_earned: number;
    item_count: number;
    created_at: string;
    firebase_uid: string | null;
  }>;

  const commissionHistory = historyRows.map((h) => {
    const items = db
      .prepare(
        `SELECT product_id, product_code, product_title, unit_price, quantity
         FROM commission_order_items WHERE commission_order_id = ?`
      )
      .all(h.id) as Array<{
      product_id: string;
      product_code: string;
      product_title: string;
      unit_price: number;
      quantity: number;
    }>;
    return {
      ownerId: h.firebase_uid || h.user_id,
      userId: h.user_id,
      entry: {
        id: h.id,
        packageId: h.package_id,
        packageTitle: h.package_title,
        commissionPercent: h.commission_percent,
        subtotal: h.subtotal,
        commissionEarned: h.commission_earned,
        itemCount: h.item_count,
        createdAt: h.created_at,
        items: items.map((item) => {
          const product = getProductFromDb(item.product_id);
          return {
            productId: item.product_id,
            code: item.product_code,
            title: item.product_title,
            unitPrice: item.unit_price,
            quantity: item.quantity,
            image: product?.image,
            svgKey: product?.svgKey,
          };
        }),
      },
    };
  });

  const withdrawalRows = db
    .prepare(
      `SELECT wr.id, wr.user_id, wr.bank_name, wr.account_holder_name, wr.account_number,
              wr.ifsc_code, wr.status, wr.admin_note, wr.created_at, wr.updated_at,
              u.name AS user_name, u.email AS user_email, u.phone AS user_phone
       FROM withdrawal_requests wr
       LEFT JOIN users u ON u.id = wr.user_id
       ORDER BY wr.created_at DESC
       LIMIT 200`
    )
    .all() as Array<{
    id: string;
    user_id: string;
    bank_name: string;
    account_holder_name: string;
    account_number: string;
    ifsc_code: string;
    status: string;
    admin_note: string;
    created_at: string;
    updated_at: string;
    user_name: string | null;
    user_email: string | null;
    user_phone: string | null;
  }>;

  const withdrawalRequests = withdrawalRows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    userName: r.user_name ?? '',
    userEmail: r.user_email ?? '',
    userPhone: r.user_phone && !r.user_phone.startsWith('fb:') ? r.user_phone : '',
    bankName: r.bank_name,
    accountHolderName: r.account_holder_name,
    accountNumber: r.account_number,
    ifscCode: r.ifsc_code,
    status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
    adminNote: r.admin_note ?? '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const codeRow = db
    .prepare("SELECT value FROM admin_settings WHERE key = 'withdrawal_code_hash'")
    .get() as { value: string } | undefined;

  const branding = getCompanyBranding();
  const products = listAllProductsFromDb();

  const referencedFiles = new Set<string>();
  if (branding.logoUrl.startsWith('/uploads/')) {
    referencedFiles.add(branding.logoUrl.slice('/uploads/'.length));
  }
  for (const prod of products) {
    if (prod.image && prod.image.startsWith('/uploads/')) {
      referencedFiles.add(prod.image.slice('/uploads/'.length));
    }
  }

  const uploadedMedia: Array<{
    mediaId: string;
    filename: string;
    contentType: string;
    dataUrl: string;
  }> = [];
  for (const filename of referencedFiles) {
    const asset = readUploadedMediaAsset(filename);
    if (asset) {
      uploadedMedia.push(asset);
    }
  }

  const blockedRegistrations = listBlockedRegistrations().map((b) => ({
    key: b.key,
    kind:
      b.kind === 'phone' || b.kind === 'phone_prefix'
        ? (b.kind as 'phone' | 'phone_prefix')
        : ('ip' as const),
    reason: b.reason,
    blockedAt: b.blocked_at,
  }));
  const registrationIps = listRegistrationIps().map((r) => ({
    ip: r.ip,
    userId: r.user_id,
    phone: r.phone,
    createdAt: r.created_at,
  }));

  res.json({
    phoneUsers,
    addresses,
    commissionHistory,
    products,
    withdrawalRequests,
    withdrawalCodeHash: codeRow?.value ?? '',
    branding,
    uploadedMedia,
    blockedRegistrations,
    registrationIps,
  });
});

// Restore permanent Cloud Firestore records into active server SQLite cache (Full Admin only)
adminRouter.post(
  '/cloud/restore',
  requireAdmin,
  adminUploadLimiter,
  express.json({ limit: '15mb' }),
  (req, res) => {
  const cloudUsers = Array.isArray(req.body?.users) ? req.body.users : [];
  const cloudPhoneUsers = Array.isArray(req.body?.phoneUsers) ? req.body.phoneUsers : [];
  const cloudAddresses = Array.isArray(req.body?.addresses) ? req.body.addresses : [];
  const cloudProducts = Array.isArray(req.body?.products) ? req.body.products : [];
  const cloudPhotos = Array.isArray(req.body?.trackingPhotos) ? req.body.trackingPhotos : [];
  const cloudHistory = Array.isArray(req.body?.commissionHistory)
    ? req.body.commissionHistory
    : [];
  const cloudWithdrawals = Array.isArray(req.body?.withdrawalRequests)
    ? req.body.withdrawalRequests
    : [];
  const cloudWithdrawalCodeHash = cleanText(req.body?.withdrawalCodeHash, 300);
  const cloudBranding = req.body?.branding as
    | { companyName?: unknown; logoUrl?: unknown; logoDataUrl?: unknown }
    | undefined;
  const cloudMedia = Array.isArray(req.body?.uploadedMedia) ? req.body.uploadedMedia : [];
  const cloudBlockedRegistrations = Array.isArray(req.body?.blockedRegistrations)
    ? req.body.blockedRegistrations
    : [];
  const cloudRegistrationIps = Array.isArray(req.body?.registrationIps)
    ? req.body.registrationIps
    : [];

  const firebaseUidToLocalUserId = new Map<string, string>();
  const knownLocalUserIds = new Set<string>();
  let restoredUsers = 0;
  let restoredAddresses = 0;
  let restoredProducts = 0;
  let restoredPhotos = 0;
  let restoredWithdrawals = 0;
  let restoredMedia = 0;
  let restoredBranding = false;
  let restoredBlocks = 0;
  let restoredRegistrationIps = 0;

  // 1. Restore uploaded media files first so logo & product image paths resolve immediately
  for (const m of cloudMedia) {
    const filename = cleanText(m?.filename, 128);
    const dataUrl = typeof m?.dataUrl === 'string' ? m.dataUrl : '';
    if (!filename || !dataUrl) continue;
    if (restoreUploadedMediaAsset(filename, dataUrl, false)) {
      restoredMedia += 1;
    }
  }

  // 2. Restore company branding if present in cloud and local is still unset/default
  if (cloudBranding && typeof cloudBranding.companyName === 'string') {
    const cloudName = cleanText(cloudBranding.companyName, 80);
    const cloudLogo = cleanText(cloudBranding.logoUrl, 500);
    const cloudLogoDataUrl =
      typeof cloudBranding.logoDataUrl === 'string' ? cloudBranding.logoDataUrl.trim() : '';

    if (cloudLogo.startsWith('/uploads/') && cloudLogoDataUrl) {
      const logoFilename = cloudLogo.slice('/uploads/'.length);
      restoreUploadedMediaAsset(logoFilename, cloudLogoDataUrl, false);
    }

    const currentNameRow = db
      .prepare("SELECT value FROM admin_settings WHERE key = 'company_name'")
      .get() as { value: string } | undefined;
    const currentLogoRow = db
      .prepare("SELECT value FROM admin_settings WHERE key = 'company_logo_url'")
      .get() as { value: string } | undefined;

    const shouldRestoreName = !currentNameRow?.value && cloudName.length >= 2;
    const shouldRestoreLogo =
      !currentLogoRow?.value && Boolean(cloudLogo) && isSafeImagePath(cloudLogo);

    if (shouldRestoreName) {
      upsertAdminSetting('company_name', cloudName);
      restoredBranding = true;
    }
    if (shouldRestoreLogo) {
      upsertAdminSetting('company_logo_url', cloudLogo);
      restoredBranding = true;
    }
  }

  // 3. Restore withdrawal code hash if unset locally
  if (cloudWithdrawalCodeHash && /^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(cloudWithdrawalCodeHash)) {
    const existingCode = db
      .prepare("SELECT value FROM admin_settings WHERE key = 'withdrawal_code_hash'")
      .get() as { value: string } | undefined;
    if (!existingCode?.value) {
      upsertAdminSetting('withdrawal_code_hash', cloudWithdrawalCodeHash);
    }
  }

  // 4. Restore phone/password users first (preserving real scrypt password hashes!)
  for (const pu of cloudPhoneUsers) {
    const userId = cleanText(pu?.userId, 64);
    const name = cleanText(pu?.name, 80) || 'KalaKart Member';
    const email = cleanText(pu?.email, 120).toLowerCase();
    const rawPhone = cleanText(pu?.phone, 160);
    const passwordHash = cleanText(pu?.passwordHash, 300);
    const firebaseUid = cleanText(pu?.firebaseUid, 128) || null;
    if (!userId || !rawPhone || !passwordHash || !/^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(passwordHash)) {
      continue;
    }

    const defaultPaymentMethod = ALLOWED_PAYMENT_METHODS.has(pu?.defaultPaymentMethod)
      ? pu.defaultPaymentMethod
      : 'UPI (Google Pay)';
    const vipLevel =
      typeof pu?.vipLevel === 'string' && /^VIP [1-5]$/.test(pu.vipLevel) ? pu.vipLevel : 'VIP 1';
    const creditScore =
      typeof pu?.creditScore === 'number' && Number.isFinite(pu.creditScore)
        ? Math.max(0, Math.min(100, Math.round(pu.creditScore)))
        : 100;
    const rawBalance =
      typeof pu?.balance === 'number' && Number.isFinite(pu.balance)
        ? Math.round(pu.balance * 100) / 100
        : 0;
    const balance = Math.max(-10000000, Math.min(10000000, rawBalance));
    const accountStatus = pu?.accountStatus === 'frozen' ? 'frozen' : 'active';
    const createdAt = cleanText(pu?.createdAt, 40) || new Date().toISOString();

    const existingById = db
      .prepare('SELECT id, firebase_uid FROM users WHERE id = ?')
      .get(userId) as { id: string; firebase_uid: string | null } | undefined;
    if (existingById) {
      knownLocalUserIds.add(existingById.id);
      if (firebaseUid) {
        firebaseUidToLocalUserId.set(firebaseUid, existingById.id);
      } else if (existingById.firebase_uid) {
        firebaseUidToLocalUserId.set(existingById.firebase_uid, existingById.id);
      }
      continue;
    }

    const existingByPhone = db
      .prepare('SELECT id FROM users WHERE phone = ?')
      .get(rawPhone) as { id: string } | undefined;
    if (existingByPhone) {
      knownLocalUserIds.add(existingByPhone.id);
      if (firebaseUid) {
        firebaseUidToLocalUserId.set(firebaseUid, existingByPhone.id);
      }
      continue;
    }

    if (firebaseUid) {
      const existingByUid = db
        .prepare('SELECT id FROM users WHERE firebase_uid = ?')
        .get(firebaseUid) as { id: string } | undefined;
      if (existingByUid) {
        knownLocalUserIds.add(existingByUid.id);
        firebaseUidToLocalUserId.set(firebaseUid, existingByUid.id);
        continue;
      }
    }

    const safeUserId = /^[a-zA-Z0-9_-]{8,64}$/.test(userId) ? userId : crypto.randomUUID();
    db.prepare(
      `INSERT INTO users (
        id, name, email, phone, password_hash, default_payment_method,
        vip_level, credit_score, balance, account_status, firebase_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      safeUserId,
      name,
      email,
      rawPhone,
      passwordHash,
      defaultPaymentMethod,
      vipLevel,
      creditScore,
      balance,
      accountStatus,
      firebaseUid,
      createdAt
    );

    knownLocalUserIds.add(safeUserId);
    if (firebaseUid) {
      firebaseUidToLocalUserId.set(firebaseUid, safeUserId);
    }
    restoredUsers += 1;
  }

  // 5. Restore Google/Firebase users (backward-compatible)
  for (const u of cloudUsers) {
    const firebaseUid = cleanText(u?.uid, 128);
    if (!firebaseUid) continue;
    const name = cleanText(u?.displayName, 80) || 'KalaKart Member';
    const rawEmail = cleanText(u?.email, 120).toLowerCase();
    const email = isSyntheticPhoneEmail(rawEmail) ? '' : rawEmail;
    const rawPhone = cleanText(u?.phone, 20);
    const normalizedPhone =
      (rawPhone ? normalizeIndianPhone(rawPhone) : null) ||
      (isSyntheticPhoneEmail(rawEmail) ? syntheticEmailToPhone(rawEmail) : null);
    const defaultPaymentMethod = ALLOWED_PAYMENT_METHODS.has(u?.defaultPaymentMethod)
      ? u.defaultPaymentMethod
      : 'UPI (Google Pay)';
    const vipLevel =
      typeof u?.vipLevel === 'string' && /^VIP [1-5]$/.test(u.vipLevel) ? u.vipLevel : 'VIP 1';
    const creditScore =
      typeof u?.creditScore === 'number' && Number.isFinite(u.creditScore)
        ? Math.max(0, Math.min(100, Math.round(u.creditScore)))
        : 100;
    const rawBalance =
      typeof u?.balance === 'number' && Number.isFinite(u.balance)
        ? Math.round(u.balance * 100) / 100
        : 0;
    const balance = Math.max(-10000000, Math.min(10000000, rawBalance));
    const accountStatus = u?.accountStatus === 'frozen' ? 'frozen' : 'active';
    const createdAt = cleanText(u?.createdAt, 40) || new Date().toISOString();

    const existingByUid = db
      .prepare('SELECT id FROM users WHERE firebase_uid = ?')
      .get(firebaseUid) as { id: string } | undefined;

    if (existingByUid) {
      firebaseUidToLocalUserId.set(firebaseUid, existingByUid.id);
      knownLocalUserIds.add(existingByUid.id);
      continue;
    }

    let existingByPhone: { id: string } | undefined;
    if (normalizedPhone) {
      existingByPhone = db
        .prepare('SELECT id FROM users WHERE phone = ?')
        .get(normalizedPhone) as { id: string } | undefined;
    }
    if (existingByPhone) {
      db.prepare('UPDATE users SET firebase_uid = ? WHERE id = ?').run(
        firebaseUid,
        existingByPhone.id
      );
      firebaseUidToLocalUserId.set(firebaseUid, existingByPhone.id);
      knownLocalUserIds.add(existingByPhone.id);
      continue;
    }

    const preferredId = cleanText(u?.linkedAccountId, 64);
    const idExists = preferredId
      ? Boolean(db.prepare('SELECT id FROM users WHERE id = ?').get(preferredId))
      : true;
    const localUserId =
      preferredId && /^[a-zA-Z0-9_-]{8,64}$/.test(preferredId) && !idExists
        ? preferredId
        : crypto.randomUUID();

    const phoneToStore = normalizedPhone || `fb:${firebaseUid}`;
    const unusableSecretHash = hashPassword(crypto.randomBytes(24).toString('hex'));

    db.prepare(
      `INSERT INTO users (
        id, name, email, phone, password_hash, default_payment_method,
        vip_level, credit_score, balance, account_status, firebase_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      localUserId,
      name,
      email,
      phoneToStore,
      unusableSecretHash,
      defaultPaymentMethod,
      vipLevel,
      creditScore,
      balance,
      accountStatus,
      firebaseUid,
      createdAt
    );

    firebaseUidToLocalUserId.set(firebaseUid, localUserId);
    knownLocalUserIds.add(localUserId);
    restoredUsers += 1;
  }

  function resolveLocalUserId(ownerId: string): string | undefined {
    const mapped = firebaseUidToLocalUserId.get(ownerId);
    if (mapped) return mapped;
    if (knownLocalUserIds.has(ownerId)) return ownerId;
    const found = db.prepare('SELECT id FROM users WHERE id = ?').get(ownerId) as
      | { id: string }
      | undefined;
    if (found) {
      knownLocalUserIds.add(found.id);
      return found.id;
    }
    return undefined;
  }

  // 6. Restore addresses (supports both Firebase UID and phone-user IDs)
  for (const addr of cloudAddresses) {
    const ownerUid = cleanText(addr?.ownerId, 128);
    const localUserId = resolveLocalUserId(ownerUid);
    const addrId = cleanText(addr?.id, 64);
    if (!localUserId || !addrId) continue;

    const exists = db.prepare('SELECT id FROM addresses WHERE id = ?').get(addrId);
    if (exists) continue;

    const label = cleanText(addr?.label, 40) || 'Home';
    const recipientName = cleanText(addr?.recipientName, 80) || 'Customer';
    const street = cleanText(addr?.street, 200) || 'Address';
    const city = cleanText(addr?.city, 80) || 'India';
    const postalCode = cleanText(addr?.postalCode, 20) || '000000';
    const phone = cleanText(addr?.phone, 20);
    const deliveryId =
      cleanText(addr?.deliveryId, 64) || `KK-${crypto.randomInt(1000000, 9999999)}`;
    const isDefault = addr?.isDefault ? 1 : 0;
    const createdAt = cleanText(addr?.createdAt, 40) || new Date().toISOString();

    db.prepare(
      `INSERT INTO addresses (
        id, user_id, label, recipient_name, street, city, postal_code, phone, delivery_id, is_default, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      addrId,
      localUserId,
      label,
      recipientName,
      street,
      city,
      postalCode,
      phone,
      deliveryId,
      isDefault,
      createdAt
    );
    restoredAddresses += 1;
  }

  // 7. Restore products
  for (const p of cloudProducts) {
    const prodId = cleanText(p?.id, 80);
    const code = cleanText(p?.code, 40);
    const title = cleanText(p?.title, 140);
    const category = cleanText(p?.category, 40) as CategoryId;
    const price = Number(p?.price);
    const artisan = cleanText(p?.artisan, 80) || 'KalaKart Artisan Guild';
    const origin = cleanText(p?.origin, 80) || 'India';
    if (!prodId || !code || !title || !ALLOWED_CATEGORIES.has(category) || !Number.isFinite(price) || price <= 0) {
      continue;
    }

    const exists = db
      .prepare('SELECT id FROM products WHERE id = ? OR code = ?')
      .get(prodId, code);
    if (exists) continue;

    const now = new Date().toISOString();
    const origPrice =
      typeof p?.originalPrice === 'number' && Number.isFinite(p.originalPrice) && p.originalPrice >= price
        ? Math.round(p.originalPrice)
        : null;
    const image = cleanText(p?.image, 300) || null;
    const safeImage = image && isSafeImagePath(image) ? image : null;
    const svgKey =
      typeof p?.svgKey === 'string' && ALLOWED_SVG_KEYS.has(p.svgKey as SvgArtKey)
        ? p.svgKey
        : null;

    db.prepare(
      `INSERT INTO products (
        id, code, title, category, price, original_price, discount_label,
        rating, review_count, artisan, origin, description, materials,
        dimensions, featured, wishlist_only, image, svg_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      prodId,
      code,
      title,
      category,
      Math.round(price),
      origPrice,
      cleanText(p?.discountLabel, 40) || null,
      typeof p?.rating === 'number' ? p.rating : 4.8,
      typeof p?.reviewCount === 'number' ? Math.round(p.reviewCount) : 0,
      artisan,
      origin,
      cleanText(p?.description, 1000) || `${title} handcrafted in ${origin}.`,
      cleanText(p?.materials, 300) || 'Handcrafted natural materials',
      cleanText(p?.dimensions, 120) || 'Standard artisan sizing',
      p?.featured ? 1 : 0,
      p?.wishlistOnly ? 1 : 0,
      safeImage,
      svgKey,
      now,
      now
    );
    restoredProducts += 1;
  }

  // 8. Restore tracking route map photos
  for (const tp of cloudPhotos) {
    const id = cleanText(tp?.id, 64);
    const addressId = cleanText(tp?.addressId, 64);
    const rawUserId = cleanText(tp?.userId, 128);
    const localUserId = resolveLocalUserId(rawUserId);
    if (!id || !addressId || !localUserId) continue;
    const addrExists = db.prepare('SELECT id FROM addresses WHERE id = ?').get(addressId);
    if (!addrExists) continue;

    const trackingCode = cleanText(tp?.trackingCode, 64);
    const checkpointStage = cleanText(tp?.checkpointStage, 60) || 'Out for Delivery';
    const companyOrigin = cleanText(tp?.companyOrigin, 120) || 'Company Storage (Jaipur)';
    const hubLocation = cleanText(tp?.hubLocation, 320);
    const courierName = cleanText(tp?.courierName, 80) || 'Kalakart';
    const productTitle = cleanText(tp?.productTitle, 160);
    const capturedAt = cleanText(tp?.capturedAt, 40) || new Date().toISOString();
    const recipientName = cleanText(tp?.recipientName, 80) || 'Customer';
    const recipientPhone = cleanText(tp?.recipientPhone, 20);
    const street = cleanText(tp?.street, 200);
    const city = cleanText(tp?.city, 80);
    const postalCode = cleanText(tp?.postalCode, 20);

    const filename = `track-map-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}.svg`;
    const resolvedUploadsDir = path.resolve(uploadsDir);
    const targetMapPath = path.resolve(resolvedUploadsDir, filename);
    if (targetMapPath.startsWith(resolvedUploadsDir + path.sep) && !fs.existsSync(targetMapPath)) {
      const svgMarkup = generateTrackingRouteMapSvg({
        trackingCode,
        checkpointStage,
        companyOrigin,
        hubLocation,
        courierName,
        productTitle,
        recipientName,
        recipientPhone,
        street,
        city,
        postalCode,
        capturedAt,
      });
      fs.writeFileSync(targetMapPath, svgMarkup, 'utf8');
    }

    const existingPhoto = db.prepare('SELECT id FROM tracking_photos WHERE id = ?').get(id);
    if (!existingPhoto) {
      db.prepare(
        `INSERT INTO tracking_photos (
          id, address_id, user_id, tracking_code, checkpoint_stage, company_origin,
          hub_location, courier_name, product_title, photo_url, captured_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        addressId,
        localUserId,
        trackingCode,
        checkpointStage,
        companyOrigin,
        hubLocation,
        courierName,
        productTitle,
        `/uploads/${filename}`,
        capturedAt
      );
      restoredPhotos += 1;
    }
  }

  // 9. Restore confirmed order history
  let restoredHistory = 0;
  for (const h of cloudHistory) {
    const ownerUid = cleanText(h?.ownerId, 128);
    const localUserId = resolveLocalUserId(ownerUid);
    const historyId = cleanText(h?.orderNumber || h?.id, 80);
    if (!localUserId || !historyId) continue;

    const exists = db.prepare('SELECT id FROM commission_orders WHERE id = ?').get(historyId);
    if (exists) continue;

    const pkg = getCommissionPackage(h?.packageId) ?? getCommissionPackage('pkg1')!;
    const subtotal =
      typeof h?.subtotal === 'number' && Number.isFinite(h.subtotal) && h.subtotal >= 0
        ? Math.round(h.subtotal * 100) / 100
        : 0;
    const rawCommissionEarned =
      typeof h?.commissionEarned === 'number' && Number.isFinite(h.commissionEarned)
        ? Math.round(h.commissionEarned * 100) / 100
        : 0;
    const commissionEarned = Math.max(0, Math.min(10000000, rawCommissionEarned));
    const itemCount =
      typeof h?.itemCount === 'number' && Number.isInteger(h.itemCount) && h.itemCount > 0
        ? h.itemCount
        : 1;
    const createdAt = cleanText(h?.createdAt, 40) || new Date().toISOString();

    db.prepare(
      `INSERT INTO commission_orders (
        id, user_id, package_id, package_title, commission_percent,
        subtotal, commission_earned, item_count, outcome, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'win', ?)`
    ).run(
      historyId,
      localUserId,
      pkg.id,
      cleanText(h?.packageTitle, 60) || pkg.title,
      typeof h?.commissionPercent === 'number' ? h.commissionPercent : pkg.percent,
      subtotal,
      commissionEarned,
      itemCount,
      createdAt
    );

    const leadProdId = cleanText(h?.leadProductId, 80) || 'kk_item';
    const leadProdCode = cleanText(h?.leadProductCode, 40) || 'KK';
    const summaryTitle = cleanText(h?.summaryTitle, 160) || 'Confirmed Order';
    db.prepare(
      `INSERT INTO commission_order_items (
        id, commission_order_id, product_id, product_code, product_title, unit_price, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      historyId,
      leadProdId,
      leadProdCode,
      summaryTitle,
      Math.round(subtotal),
      itemCount
    );
    restoredHistory += 1;
  }

  // 10. Restore withdrawal requests
  for (const w of cloudWithdrawals) {
    const id = cleanText(w?.id, 64);
    const rawUserId = cleanText(w?.userId, 128);
    const localUserId = resolveLocalUserId(rawUserId);
    if (!id || !localUserId) continue;

    const exists = db.prepare('SELECT id FROM withdrawal_requests WHERE id = ?').get(id);
    if (exists) continue;

    const bankName = cleanText(w?.bankName, 120);
    const accountHolderName = cleanText(w?.accountHolderName, 120);
    const accountNumber = cleanText(w?.accountNumber, 64);
    const ifscCode = cleanText(w?.ifscCode, 32);
    if (!bankName || !accountHolderName || !accountNumber || !ifscCode) continue;

    const status =
      w?.status === 'approved' || w?.status === 'rejected' ? w.status : 'pending';
    const adminNote = cleanText(w?.adminNote, 240);
    const createdAt = cleanText(w?.createdAt, 40) || new Date().toISOString();
    const updatedAt = cleanText(w?.updatedAt, 40) || createdAt;

    db.prepare(
      `INSERT INTO withdrawal_requests (
        id, user_id, bank_name, account_holder_name, account_number,
        ifsc_code, status, admin_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      localUserId,
      bankName,
      accountHolderName,
      accountNumber,
      ifscCode,
      status,
      adminNote,
      createdAt,
      updatedAt
    );
    restoredWithdrawals += 1;
  }

  // Restore anti-spam blocked IPs / phone prefixes and registered IPs from Cloud Firestore
  for (const b of cloudBlockedRegistrations) {
    const key = cleanText(b?.key, 200);
    const kind =
      b?.kind === 'phone' || b?.kind === 'phone_prefix' ? b.kind : 'ip';
    const reason = cleanText(b?.reason, 240);
    const blockedAt = cleanText(b?.blockedAt, 40) || new Date().toISOString();
    if (!key) continue;
    if (upsertBlockedRegistration({ key, kind, reason, blockedAt })) {
      restoredBlocks += 1;
    }
  }

  for (const r of cloudRegistrationIps) {
    const ip = cleanText(r?.ip, 80);
    const userId = cleanText(r?.userId, 128);
    const phone = cleanText(r?.phone, 20);
    const createdAt = cleanText(r?.createdAt, 40) || new Date().toISOString();
    if (!ip || !userId) continue;
    if (upsertRegistrationIp({ ip, userId, phone, createdAt })) {
      restoredRegistrationIps += 1;
    }
  }

  res.json({
    restoredUsers,
    restoredAddresses,
    restoredProducts,
    restoredPhotos,
    restoredHistory,
    restoredWithdrawals,
    restoredMedia,
    restoredBranding,
    restoredBlocks,
    restoredRegistrationIps,
  });
});

// Withdrawal Management (Full Admin only)
function getEnvWithdrawalCode(): string {
  return typeof process.env.WITHDRAWAL_CODE === 'string'
    ? process.env.WITHDRAWAL_CODE.trim()
    : '';
}

function getStoredWithdrawalCodeHash(): string | null {
  const row = db
    .prepare("SELECT value FROM admin_settings WHERE key = 'withdrawal_code_hash'")
    .get() as { value: string } | undefined;
  return row?.value ?? null;
}

adminRouter.get('/withdrawals', requireAdmin, (req: AdminRequest, res) => {
  const statusFilter = cleanText(req.query.status, 20).toLowerCase();
  const q = cleanText(req.query.q, 120).toLowerCase();

  const rows = db
    .prepare(
      `SELECT
        wr.id, wr.user_id, wr.bank_name, wr.account_holder_name, wr.account_number,
        wr.ifsc_code, wr.status, wr.admin_note, wr.created_at, wr.updated_at,
        u.name AS user_name, u.email AS user_email, u.phone AS user_phone, u.balance AS user_balance
      FROM withdrawal_requests wr
      INNER JOIN users u ON u.id = wr.user_id
      ORDER BY wr.created_at DESC
      LIMIT 200`
    )
    .all() as Array<{
    id: string;
    user_id: string;
    bank_name: string;
    account_holder_name: string;
    account_number: string;
    ifsc_code: string;
    status: string;
    admin_note: string;
    created_at: string;
    updated_at: string;
    user_name: string;
    user_email: string;
    user_phone: string;
    user_balance: number;
  }>;

  const filtered = rows
    .filter((r) => {
      if (
        (statusFilter === 'pending' ||
          statusFilter === 'approved' ||
          statusFilter === 'rejected') &&
        r.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      const visiblePhone = r.user_phone.startsWith('fb:') ? '' : r.user_phone;
      return (
        r.id.toLowerCase().includes(q) ||
        r.user_name.toLowerCase().includes(q) ||
        (r.user_email ?? '').toLowerCase().includes(q) ||
        visiblePhone.toLowerCase().includes(q) ||
        r.bank_name.toLowerCase().includes(q) ||
        r.account_holder_name.toLowerCase().includes(q) ||
        r.account_number.toLowerCase().includes(q) ||
        r.ifsc_code.toLowerCase().includes(q)
      );
    })
    .map((r) => ({
      id: r.id,
      userId: r.user_id,
      userName: r.user_name,
      userEmail: r.user_email ?? '',
      userPhone: r.user_phone.startsWith('fb:') ? '' : r.user_phone,
      userBalance: typeof r.user_balance === 'number' ? r.user_balance : 0,
      bankName: r.bank_name,
      accountHolderName: r.account_holder_name,
      accountNumber: r.account_number,
      ifscCode: r.ifsc_code,
      status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
      adminNote: r.admin_note ?? '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

  const envCode = getEnvWithdrawalCode();
  const storedHash = getStoredWithdrawalCodeHash();

  res.json({
    codeConfig: {
      configured: Boolean(envCode || storedHash),
      usesEnvCode: Boolean(envCode),
    },
    requests: filtered,
  });
});

adminRouter.put('/withdrawals/code', requireAdmin, (req: AdminRequest, res) => {
  const envCode = getEnvWithdrawalCode();
  const clearCode = Boolean(req.body?.clearCode);
  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

  if (envCode) {
    res.status(400).json({
      error: 'Withdrawal code is managed via WITHDRAWAL_CODE environment variable.',
    });
    return;
  }

  if (clearCode) {
    db.prepare("DELETE FROM admin_settings WHERE key = 'withdrawal_code_hash'").run();
  } else {
    if (rawCode.length < 4 || rawCode.length > 64) {
      res.status(400).json({ error: 'Withdrawal code must be between 4 and 64 characters.' });
      return;
    }
    upsertAdminSetting('withdrawal_code_hash', hashPassword(rawCode));
  }

  const storedHash = getStoredWithdrawalCodeHash();
  res.json({
    codeConfig: {
      configured: Boolean(storedHash),
      usesEnvCode: false,
    },
  });
});

adminRouter.patch('/withdrawals/:id', requireAdmin, (req: AdminRequest, res) => {
  const requestId = cleanText(req.params.id, 64);
  const statusRaw = cleanText(req.body?.status, 20).toLowerCase();
  const adminNote = cleanText(req.body?.adminNote, 240);

  if (statusRaw !== 'pending' && statusRaw !== 'approved' && statusRaw !== 'rejected') {
    res.status(400).json({ error: 'Status must be pending, approved, or rejected.' });
    return;
  }

  const existing = db
    .prepare(
      `SELECT id, user_id, bank_name, account_number, status
       FROM withdrawal_requests WHERE id = ?`
    )
    .get(requestId) as
    | { id: string; user_id: string; bank_name: string; account_number: string; status: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Withdrawal request not found.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE withdrawal_requests
     SET status = ?, admin_note = ?, updated_at = ?
     WHERE id = ?`
  ).run(statusRaw, adminNote, now, requestId);

  if (statusRaw !== existing.status && (statusRaw === 'approved' || statusRaw === 'rejected')) {
    const last4 = existing.account_number.slice(-4);
    const title =
      statusRaw === 'approved'
        ? 'Withdrawal Request Approved'
        : 'Withdrawal Request Rejected';
    const baseMsg =
      statusRaw === 'approved'
        ? `Your withdrawal request ${existing.id} for ${existing.bank_name} (••••${last4}) has been approved by the financial department.`
        : `Your withdrawal request ${existing.id} for ${existing.bank_name} (••••${last4}) was declined.`;
    const fullMsg = adminNote ? `${baseMsg} Note: ${adminNote}` : baseMsg;
    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(crypto.randomUUID(), existing.user_id, title, fullMsg, now);
  }

  const updated = db
    .prepare(
      `SELECT
        wr.id, wr.user_id, wr.bank_name, wr.account_holder_name, wr.account_number,
        wr.ifsc_code, wr.status, wr.admin_note, wr.created_at, wr.updated_at,
        u.name AS user_name, u.email AS user_email, u.phone AS user_phone, u.balance AS user_balance
      FROM withdrawal_requests wr
      INNER JOIN users u ON u.id = wr.user_id
      WHERE wr.id = ?`
    )
    .get(requestId) as {
    id: string;
    user_id: string;
    bank_name: string;
    account_holder_name: string;
    account_number: string;
    ifsc_code: string;
    status: string;
    admin_note: string;
    created_at: string;
    updated_at: string;
    user_name: string;
    user_email: string;
    user_phone: string;
    user_balance: number;
  };

  res.json({
    request: {
      id: updated.id,
      userId: updated.user_id,
      userName: updated.user_name,
      userEmail: updated.user_email ?? '',
      userPhone: updated.user_phone.startsWith('fb:') ? '' : updated.user_phone,
      userBalance: typeof updated.user_balance === 'number' ? updated.user_balance : 0,
      bankName: updated.bank_name,
      accountHolderName: updated.account_holder_name,
      accountNumber: updated.account_number,
      ifscCode: updated.ifsc_code,
      status:
        updated.status === 'approved' || updated.status === 'rejected'
          ? updated.status
          : 'pending',
      adminNote: updated.admin_note ?? '',
      createdAt: updated.created_at,
      updatedAt: updated.updated_at,
    },
  });
});

// Full-Admin-only Company Branding (name & logo)
adminRouter.get('/branding', requireAdmin, (_req: AdminRequest, res) => {
  res.json({ branding: getCompanyBranding() });
});

adminRouter.post(
  '/branding/upload-logo',
  requireAdmin,
  adminUploadLimiter,
  express.json({ limit: '5mb' }),
  (req: AdminRequest, res) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
    const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(
      dataUrl
    );
    if (!match) {
      res.status(400).json({
        error: 'Please upload a valid PNG, JPG, WebP, or GIF logo image file.',
      });
      return;
    }

    const mime = match[1].toLowerCase();
    const ext = IMAGE_MIME_EXT[mime];
    if (!ext) {
      res.status(400).json({ error: 'Unsupported image file format.' });
      return;
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 3 * 1024 * 1024) {
      res.status(400).json({ error: 'Logo file must be under 3 MB.' });
      return;
    }

    if (!matchesImageMagicBytes(buffer, ext)) {
      res.status(400).json({ error: 'Uploaded file does not match a valid image header.' });
      return;
    }

    const safeFilename = `logo-${crypto.randomUUID()}.${ext}`;
    const resolvedUploadsDir = path.resolve(uploadsDir);
    const targetPath = path.resolve(resolvedUploadsDir, safeFilename);
    if (!targetPath.startsWith(resolvedUploadsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({ logoUrl: `/uploads/${safeFilename}` });
  }
);

adminRouter.put('/branding', requireAdmin, (req: AdminRequest, res) => {
  const companyName = cleanText(req.body?.companyName, 80);
  const logoUrl = cleanText(req.body?.logoUrl, 500);

  if (companyName.length < 2) {
    res.status(400).json({ error: 'Company name must be at least 2 characters.' });
    return;
  }

  if (logoUrl && !isSafeImagePath(logoUrl)) {
    res.status(400).json({
      error: 'Logo URL must be an uploaded image or a valid http(s) image link.',
    });
    return;
  }

  upsertAdminSetting('company_name', companyName);
  upsertAdminSetting('company_logo_url', logoUrl);

  res.json({ branding: getCompanyBranding() });
});

