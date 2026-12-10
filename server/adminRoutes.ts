import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  hashPassword,
  requireAdmin,
  requireAdminOrStaff,
  signAdminToken,
  verifyFixedSecret,
  verifyPassword,
  type AdminRequest,
} from './auth.ts';
import { db, uploadsDir } from './db.ts';
import {
  CATEGORIES,
  type CategoryId,
  type Product,
  type SvgArtKey,
} from '../src/shared/catalog.ts';
import { normalizeIndianPhone } from '../src/shared/phone.ts';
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

export const adminRouter = express.Router();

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
adminRouter.post('/setup', (req, res) => {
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

  const hash = hashPassword(passcode);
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
adminRouter.post('/login', (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode) {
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

  const isFullAdmin = envPass
    ? verifyFixedSecret(passcode, envPass)
    : verifyPassword(passcode, storedHash!);

  if (isFullAdmin) {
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
  const isStaff = envStaffPass
    ? verifyFixedSecret(passcode, envStaffPass)
    : storedStaffHash
      ? verifyPassword(passcode, storedStaffHash)
      : false;

  if (isStaff) {
    res.json({
      token: signAdminToken('staff'),
      role: 'staff',
      staffPermissions: {
        allowSensitiveUserEdits: getStaffAllowSensitiveEdits(),
      },
    });
    return;
  }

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
    if (nextBalance < 0) {
      res.status(400).json({
        error: 'Cannot deduct more than the user current balance.',
      });
      return;
    }
    if (nextBalance > 10000000) {
      res.status(400).json({ error: 'Resulting balance exceeds allowed limit.' });
      return;
    }
  } else if (req.body?.balance !== undefined) {
    const directBalance = Number(req.body.balance);
    if (!Number.isFinite(directBalance) || directBalance < 0 || directBalance > 10000000) {
      res.status(400).json({ error: 'Balance must be 0 or greater.' });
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
        a.id, a.user_id, a.label, a.recipient_name, a.street, a.city, a.postal_code, a.phone, a.is_default,
        u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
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
    is_default: number;
    user_name: string;
    user_email: string;
    user_phone: string;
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

      if (searchBy === 'email') return emailMatches;
      if (searchBy === 'phone') return phoneMatches;
      if (searchBy === 'name') return nameMatches;

      return (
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
      isDefault: Boolean(r.is_default),
      userName: r.user_name,
      userEmail: r.user_email,
      userPhone: r.user_phone.startsWith('fb:') ? '' : r.user_phone,
      latestTrackingCode: r.latest_tracking_code,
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
              a.street, a.city, a.postal_code,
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
        latest_tracking_code: string | null;
      }
    | undefined;

  if (!addr) {
    res.status(404).json({ error: 'User address not found.' });
    return;
  }

  const stageInput = cleanText(req.body?.checkpointStage, 50);
  const checkpointStage = CHECKPOINT_STAGE_PHOTOS[stageInput]
    ? stageInput
    : 'Out for Delivery';

  const companyOrigin = 'Company Storage (Jaipur)';
  const trackingCode =
    cleanText(req.body?.trackingCode, 32) ||
    addr.latest_tracking_code ||
    `BD-${crypto.randomInt(1000000, 9999999)}`;
  const courierName = 'Company Storage Dispatch';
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

// Restore permanent Cloud Firestore records into active server SQLite cache (Full Admin only)
adminRouter.post('/cloud/restore', requireAdmin, (req, res) => {
  const cloudUsers = Array.isArray(req.body?.users) ? req.body.users : [];
  const cloudAddresses = Array.isArray(req.body?.addresses) ? req.body.addresses : [];
  const cloudProducts = Array.isArray(req.body?.products) ? req.body.products : [];
  const cloudPhotos = Array.isArray(req.body?.trackingPhotos) ? req.body.trackingPhotos : [];

  const firebaseUidToLocalUserId = new Map<string, string>();
  let restoredUsers = 0;
  let restoredAddresses = 0;
  let restoredProducts = 0;
  let restoredPhotos = 0;

  for (const u of cloudUsers) {
    const firebaseUid = cleanText(u?.uid, 128);
    if (!firebaseUid) continue;
    const name = cleanText(u?.displayName, 80) || 'KalaKart Member';
    const email = cleanText(u?.email, 120).toLowerCase();
    const rawPhone = cleanText(u?.phone, 20);
    const normalizedPhone = rawPhone ? normalizeIndianPhone(rawPhone) : null;
    const defaultPaymentMethod = ALLOWED_PAYMENT_METHODS.has(u?.defaultPaymentMethod)
      ? u.defaultPaymentMethod
      : 'UPI (Google Pay)';
    const vipLevel =
      typeof u?.vipLevel === 'string' && /^VIP [1-5]$/.test(u.vipLevel) ? u.vipLevel : 'VIP 1';
    const creditScore =
      typeof u?.creditScore === 'number' && Number.isFinite(u.creditScore)
        ? Math.max(0, Math.min(100, Math.round(u.creditScore)))
        : 100;
    const balance =
      typeof u?.balance === 'number' && Number.isFinite(u.balance)
        ? Math.max(0, Math.round(u.balance * 100) / 100)
        : 0;
    const accountStatus = u?.accountStatus === 'frozen' ? 'frozen' : 'active';
    const createdAt = cleanText(u?.createdAt, 40) || new Date().toISOString();

    const existingByUid = db
      .prepare('SELECT id FROM users WHERE firebase_uid = ?')
      .get(firebaseUid) as { id: string } | undefined;

    if (existingByUid) {
      firebaseUidToLocalUserId.set(firebaseUid, existingByUid.id);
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
    restoredUsers += 1;
  }

  for (const addr of cloudAddresses) {
    const ownerUid = cleanText(addr?.ownerId, 128);
    const localUserId = firebaseUidToLocalUserId.get(ownerUid);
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
    const isDefault = addr?.isDefault ? 1 : 0;
    const createdAt = cleanText(addr?.createdAt, 40) || new Date().toISOString();

    db.prepare(
      `INSERT INTO addresses (
        id, user_id, label, recipient_name, street, city, postal_code, phone, is_default, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      addrId,
      localUserId,
      label,
      recipientName,
      street,
      city,
      postalCode,
      phone,
      isDefault,
      createdAt
    );
    restoredAddresses += 1;
  }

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

  for (const tp of cloudPhotos) {
    const id = cleanText(tp?.id, 64);
    const addressId = cleanText(tp?.addressId, 64);
    const rawUserId = cleanText(tp?.userId, 128);
    const localUserId =
      firebaseUidToLocalUserId.get(rawUserId) ??
      (db.prepare('SELECT id FROM users WHERE id = ?').get(rawUserId)
        ? rawUserId
        : undefined);
    if (!id || !addressId || !localUserId) continue;
    const addrExists = db.prepare('SELECT id FROM addresses WHERE id = ?').get(addressId);
    if (!addrExists) continue;

    const trackingCode = cleanText(tp?.trackingCode, 64);
    const checkpointStage = cleanText(tp?.checkpointStage, 60) || 'Out for Delivery';
    const companyOrigin = cleanText(tp?.companyOrigin, 120) || 'Company Storage (Jaipur)';
    const hubLocation = cleanText(tp?.hubLocation, 320);
    const courierName = cleanText(tp?.courierName, 80) || 'Company Storage Dispatch';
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

  res.json({
    restoredUsers,
    restoredAddresses,
    restoredProducts,
    restoredPhotos,
  });
});

