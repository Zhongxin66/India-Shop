import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import {
  hashPassword,
  hashPasswordAsync,
  requireAuth,
  requireTokenUser,
  signAuthToken,
  verifyFixedSecret,
  verifyPassword,
  verifyPasswordAsync,
} from './server/auth.ts';
import {
  createAuthFailureTracker,
  createConcurrencyGuard,
  createRateLimiter,
  getClientIp,
  securityHeadersMiddleware,
} from './server/security.ts';
import {
  checkRegistrationAllowed,
  isIpBlockedFromApp,
  logRegistrationAttempt,
  recordSuccessfulRegistration,
} from './server/registrationGuard.ts';
import {
  adminRouter,
  getCompanyBranding,
  getProductFromDb,
  listAllProductsFromDb,
} from './server/adminRoutes.ts';
import type { AuthedRequest } from './server/auth.ts';
import { db, uploadsDir } from './server/db.ts';
import {
  fetchUserCloudProfileWithIdToken,
  verifyFirebaseIdToken,
} from './server/firebaseAdmin.ts';
import { generateTrackingRouteMapSvg } from './server/trackingMap.ts';
import { CATEGORIES } from './src/shared/catalog.ts';
import { normalizeIndianPhone } from './src/shared/phone.ts';
import {
  isSyntheticPhoneEmail,
  isValidStorefrontFirebaseAccount,
  syntheticEmailToPhone,
} from './src/shared/firebasePhoneAuth.ts';
import { getCommissionPackage } from './src/shared/commission.ts';

dotenv.config();

function resolveServerPort(): number {
  const portFlagIndex = process.argv.indexOf('--port');
  if (portFlagIndex !== -1 && process.argv[portFlagIndex + 1]) {
    const cliPort = Number(process.argv[portFlagIndex + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0) return cliPort;
  }

  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);
  if (Number.isInteger(envPort) && envPort > 0 && envPort !== nginxPort) {
    return envPort;
  }

  const defaultPort = Number(process.env.DEFAULT_APP_PORT);
  return Number.isInteger(defaultPort) && defaultPort > 0 ? defaultPort : 3000;
}

const PORT = resolveServerPort();
const ALLOWED_PAYMENT_METHODS = new Set([
  'UPI (Google Pay)',
  'Credit / Debit Card',
  'NetBanking',
  'Cash on Delivery',
]);
const ORDER_STEPS = ['Order Placed', 'Packed', 'Shipped', 'Delivered'] as const;
const REQUIRED_INVITATION_CODE = 'INF541';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeadersMiddleware);

const LARGE_ADMIN_BODY_PATHS = new Set([
  '/api/admin/products/upload-image',
  '/api/admin/branding/upload-logo',
  '/api/admin/cloud/restore',
]);

const healthLimiter = createRateLimiter({
  name: 'health',
  windowMs: 60 * 1000,
  maxRequests: 120,
  maxKeys: 5000,
});

const apiConcurrencyGuard = createConcurrencyGuard(
  200,
  'Server is currently handling high traffic. Please retry in a moment.'
);

const apiBurstLimiter = createRateLimiter({
  name: 'api-burst',
  windowMs: 5 * 1000,
  maxRequests: 45,
  maxKeys: 10000,
  skip: (req) => req.path === '/health',
  message: 'Too many requests sent too quickly. Please wait a moment and try again.',
});

const apiGeneralLimiter = createRateLimiter({
  name: 'api-general',
  windowMs: 60 * 1000,
  maxRequests: 180,
  maxKeys: 10000,
  skip: (req) => req.path === '/health',
  message: 'Too many requests. Please slow down and try again shortly.',
});

const authLimiter = createRateLimiter({
  name: 'auth',
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  maxKeys: 10000,
  message: 'Too many sign-in or registration attempts. Please wait a few minutes and try again.',
});

const sensitiveActionLimiter = createRateLimiter({
  name: 'sensitive-action',
  windowMs: 10 * 60 * 1000,
  maxRequests: 25,
  maxKeys: 10000,
  message: 'Too many requests for this action. Please wait a moment and try again.',
});

const loginFailures = createAuthFailureTracker({
  maxFailures: 8,
  windowMs: 15 * 60 * 1000,
  blockMs: 5 * 60 * 1000,
});

app.use('/api', apiConcurrencyGuard, apiBurstLimiter, apiGeneralLimiter);

const defaultJsonParser = express.json({ limit: '256kb' });
app.use((req, res, next) => {
  // Defer large JSON parsing until after requireAdmin runs on admin upload/restore routes
  if (req.method === 'POST' && LARGE_ADMIN_BODY_PATHS.has(req.path)) {
    next();
    return;
  }
  defaultJsonParser(req, res, next);
});

app.use(
  '/uploads',
  express.static(uploadsDir, {
    maxAge: '7d',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  })
);

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function formatExpectedDelivery(daysFromNow: number): string {
  const target = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
  return target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function generateUniqueAddressDeliveryId(): string {
  for (let i = 0; i < 8; i += 1) {
    const candidate = `KK-${crypto.randomInt(1000000, 9999999)}`;
    const existing = db
      .prepare('SELECT id FROM addresses WHERE delivery_id = ?')
      .get(candidate);
    if (!existing) return candidate;
  }
  return `KK-${crypto.randomInt(1000000, 9999999)}${crypto.randomInt(10, 99)}`;
}

// Admin routes
app.use('/api/admin', adminRouter);

let brandingCache: { expiresAt: number; payload: { branding: ReturnType<typeof getCompanyBranding> } } | null = null;
let catalogCache: { expiresAt: number; products: ReturnType<typeof listAllProductsFromDb> } | null = null;

// Health check (verifies API + SQLite database connectivity)
app.get('/api/health', healthLimiter, (_req, res) => {
  try {
    db.prepare('SELECT 1 AS ok').get();
    res.json({ ok: true, database: 'connected' });
  } catch {
    res.status(500).json({ ok: false, database: 'error' });
  }
});

// Public Company Branding (short TTL cache absorbs read spikes)
app.get('/api/branding', (_req, res) => {
  const now = Date.now();
  if (!brandingCache || brandingCache.expiresAt <= now) {
    brandingCache = {
      expiresAt: now + 3000,
      payload: { branding: getCompanyBranding() },
    };
  }
  res.setHeader('Cache-Control', 'public, max-age=5');
  res.json(brandingCache.payload);
});

// Public Catalog (short TTL cache absorbs read spikes)
app.get('/api/catalog', (req, res) => {
  const q = cleanText(req.query.q, 80).toLowerCase();
  const category = cleanText(req.query.category, 40);

  const now = Date.now();
  if (!catalogCache || catalogCache.expiresAt <= now) {
    catalogCache = {
      expiresAt: now + 3000,
      products: listAllProductsFromDb(),
    };
  }

  const allProducts = catalogCache.products;
  const filtered =
    !q && !category
      ? allProducts
      : allProducts.filter((product) => {
          if (product.wishlistOnly) return false;
          const matchesCategory =
            !category || category === 'All' || product.category === category;
          const matchesQuery =
            !q ||
            product.code.toLowerCase().includes(q) ||
            product.title.toLowerCase().includes(q) ||
            product.category.toLowerCase().includes(q) ||
            product.artisan.toLowerCase().includes(q) ||
            product.origin.toLowerCase().includes(q);
          return matchesCategory && matchesQuery;
        });

  res.setHeader('Cache-Control', 'public, max-age=3');
  res.json({
    categories: CATEGORIES,
    products: filtered,
  });
});

// Pre-check anti-spam registration rules BEFORE client creates a Firebase Auth user
app.post('/api/auth/check-registration', authLimiter, (req, res) => {
  const clientIp = getClientIp(req);
  const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const normalizedPhone = rawPhone ? normalizeIndianPhone(rawPhone) : null;

  if (rawPhone && !normalizedPhone) {
    res.status(400).json({
      error: 'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).',
    });
    return;
  }

  // Allow existing exact phone account to fall through to duplicate handling without prefix ban
  if (normalizedPhone) {
    const existingPhone = db
      .prepare('SELECT id FROM users WHERE phone = ?')
      .get(normalizedPhone);
    if (existingPhone) {
      res.status(409).json({
        error: 'This phone number is already registered. Please sign in instead.',
      });
      return;
    }
  }

  const check = checkRegistrationAllowed(clientIp, normalizedPhone);
  if (!check.allowed) {
    res.status(403).json({
      error: check.error ?? 'Registration blocked due to suspicious activity.',
      code: check.code ?? 'REGISTRATION_BLOCKED',
    });
    return;
  }

  res.json({ allowed: true });
});

// Register (India Phone Number + Password + Invitation Code, duplicate phone & spam prevented)
app.post('/api/auth/register', authLimiter, async (req, res) => {
  const clientIp = getClientIp(req);
  const rawName = cleanText(req.body?.name, 80);
  const normalizedPhone = normalizeIndianPhone(req.body?.phone);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const invitationCode = cleanText(req.body?.invitationCode, 32);

  if (rawName.length < 2) {
    res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    return;
  }
  if (!normalizedPhone) {
    res.status(400).json({
      error: 'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    return;
  }
  if (!invitationCode || invitationCode !== REQUIRED_INVITATION_CODE) {
    res.status(400).json({
      error: 'Invalid invitation code. Please enter a valid invitation code to register.',
    });
    return;
  }

  const existing = db
    .prepare('SELECT id FROM users WHERE phone = ?')
    .get(normalizedPhone);
  if (existing) {
    logRegistrationAttempt({
      ip: clientIp,
      phone: normalizedPhone,
      outcome: 'phone_duplicate',
    });
    res.status(409).json({
      error: 'This phone number is already registered. Please sign in instead.',
    });
    return;
  }

  const regCheck = checkRegistrationAllowed(clientIp, normalizedPhone);
  if (!regCheck.allowed) {
    res.status(403).json({
      error: regCheck.error ?? 'Registration blocked due to suspicious activity.',
      code: regCheck.code ?? 'REGISTRATION_BLOCKED',
    });
    return;
  }

  const name = rawName;
  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPasswordAsync(password);
  if (!passwordHash) {
    res.setHeader('Retry-After', '5');
    res.status(503).json({ error: 'Server is busy handling traffic. Please retry shortly.' });
    return;
  }

  try {
    db.prepare(
      `INSERT INTO users (id, name, email, phone, password_hash, default_payment_method, created_at)
       VALUES (?, ?, '', ?, ?, 'UPI (Google Pay)', ?)`
    ).run(userId, name, normalizedPhone, passwordHash, now);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE') || msg.includes('constraint')) {
      res.status(409).json({
        error: 'This phone number is already registered. Please sign in instead.',
      });
      return;
    }
    throw err;
  }

  recordSuccessfulRegistration({
    ip: clientIp,
    userId,
    phone: normalizedPhone,
  });

  const token = signAuthToken(userId, normalizedPhone);
  res.status(201).json({
    token,
    user: {
      id: userId,
      name,
      email: '',
      phone: normalizedPhone,
      defaultPaymentMethod: 'UPI (Google Pay)',
      vipLevel: 'VIP 1',
      creditScore: 100,
      balance: 0,
      accountStatus: 'active',
      createdAt: now,
    },
  });
});

// Login (India Phone Number + Password)
app.post('/api/auth/login', authLimiter, async (req, res) => {
  const clientIp = getClientIp(req);
  if (isIpBlockedFromApp(clientIp)) {
    res.status(403).json({
      error: 'This IP address has been blocked from accessing the app due to suspicious activity.',
      code: 'IP_BLOCKED',
    });
    return;
  }
  if (loginFailures.checkBlocked(req, res)) {
    return;
  }

  const normalizedPhone = normalizeIndianPhone(req.body?.phone);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!normalizedPhone || !password || password.length > 128) {
    res.status(400).json({
      error: 'Please enter a valid Indian phone number and password.',
    });
    return;
  }

  const row = db
    .prepare(
      `SELECT id, name, email, phone, password_hash, default_payment_method, vip_level, credit_score, balance, account_status, created_at
       FROM users WHERE phone = ?`
    )
    .get(normalizedPhone) as
    | {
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
        created_at: string;
      }
    | undefined;

  const passwordCheck = row ? await verifyPasswordAsync(password, row.password_hash) : false;
  if (passwordCheck === 'busy') {
    res.setHeader('Retry-After', '5');
    res.status(503).json({ error: 'Server is busy handling traffic. Please retry shortly.' });
    return;
  }

  if (!row || !passwordCheck) {
    loginFailures.recordFailure(req);
    res.status(401).json({ error: 'Invalid phone number or password.' });
    return;
  }

  loginFailures.recordSuccess(req);
  const accountStatus = row.account_status === 'frozen' ? 'frozen' : 'active';
  const token = signAuthToken(row.id, row.phone);
  res.json({
    token,
    user: {
      id: row.id,
      name: row.name,
      email: row.email ?? '',
      phone: row.phone.startsWith('fb:') ? '' : row.phone,
      defaultPaymentMethod: row.default_payment_method,
      vipLevel: row.vip_level ?? 'VIP 1',
      creditScore: typeof row.credit_score === 'number' ? row.credit_score : 100,
      balance: typeof row.balance === 'number' ? row.balance : 0,
      accountStatus,
      createdAt: row.created_at,
    },
  });
});

// Firebase Auth Sign In / Register (verifies Firebase ID token and links/creates account)
app.post('/api/auth/firebase', authLimiter, async (req, res) => {
  if (isIpBlockedFromApp(getClientIp(req))) {
    res.status(403).json({
      error: 'This IP address has been blocked from accessing the app due to suspicious activity.',
      code: 'IP_BLOCKED',
    });
    return;
  }
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  const mode = req.body?.mode === 'register' ? 'register' : 'login';
  const invitationCode = cleanText(req.body?.invitationCode, 32);
  const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const requestedName = cleanText(req.body?.name, 80);

  if (!idToken) {
    res.status(400).json({ error: 'Firebase authentication token is required.' });
    return;
  }

  let decoded;
  try {
    decoded = await verifyFirebaseIdToken(idToken);
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase authentication token.' });
    return;
  }

  const signInProvider =
    typeof decoded.firebase?.sign_in_provider === 'string'
      ? decoded.firebase.sign_in_provider
      : null;

  if (
    !decoded.uid ||
    !isValidStorefrontFirebaseAccount({
      email: decoded.email,
      emailVerified: decoded.email_verified,
      signInProvider,
    })
  ) {
    res.status(403).json({
      error: 'A verified Google account or valid mobile account is required to continue.',
    });
    return;
  }

  const firebaseUid = decoded.uid;
  const isPhoneAuthAccount =
    signInProvider === 'password' && isSyntheticPhoneEmail(decoded.email);
  const phoneFromToken = isPhoneAuthAccount ? syntheticEmailToPhone(decoded.email) : null;
  const email = isPhoneAuthAccount ? '' : cleanText(decoded.email ?? '', 120).toLowerCase();
  const displayName = requestedName || cleanText(decoded.name ?? '', 80) || 'KalaKart Member';

  type FirebaseUserDbRow = {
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
  };

  let row = db
    .prepare(
      `SELECT id, name, email, phone, default_payment_method, vip_level, credit_score, balance, account_status, created_at
       FROM users WHERE firebase_uid = ?`
    )
    .get(firebaseUid) as FirebaseUserDbRow | undefined;

  if (!row) {
    const cloudProfile = await fetchUserCloudProfileWithIdToken(idToken, firebaseUid);

    if (!cloudProfile) {
      if (mode !== 'register') {
        res.status(404).json({
          error: isPhoneAuthAccount
            ? 'No account found for this mobile number. Please switch to Register and enter your invitation code.'
            : 'No account found for this Google account. Please switch to Register and enter your invitation code.',
        });
        return;
      }

      if (invitationCode !== REQUIRED_INVITATION_CODE) {
        res.status(400).json({
          error: 'Invalid invitation code. Please enter a valid invitation code to register.',
        });
        return;
      }
    }

    let phoneToStore = `fb:${firebaseUid}`;
    const candidatePhone = phoneFromToken || rawPhone || cloudProfile?.phone || '';
    if (candidatePhone) {
      const normalizedPhone = normalizeIndianPhone(candidatePhone);
      if (rawPhone && !normalizedPhone) {
        res.status(400).json({
          error: 'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).',
        });
        return;
      }
      if (normalizedPhone) {
        const existingPhone = db
          .prepare('SELECT id FROM users WHERE phone = ?')
          .get(normalizedPhone) as { id: string } | undefined;
        if (existingPhone) {
          if (rawPhone && !phoneFromToken) {
            res.status(409).json({
              error: 'This phone number is already registered. Please sign in with your phone and password.',
            });
            return;
          }
          // Link existing local phone row to this verified Firebase Auth phone account
          if (phoneFromToken) {
            db.prepare('UPDATE users SET firebase_uid = ? WHERE id = ?').run(
              firebaseUid,
              existingPhone.id
            );
            const linkedRow = db
              .prepare(
                `SELECT id, name, email, phone, default_payment_method, vip_level, credit_score, balance, account_status, created_at
                 FROM users WHERE id = ?`
              )
              .get(existingPhone.id) as FirebaseUserDbRow;
            const token = signAuthToken(linkedRow.id, linkedRow.phone);
            res.json({
              token,
              user: {
                id: linkedRow.id,
                name: linkedRow.name,
                email: isSyntheticPhoneEmail(linkedRow.email) ? '' : linkedRow.email ?? '',
                phone: linkedRow.phone.startsWith('fb:') ? '' : linkedRow.phone,
                defaultPaymentMethod: linkedRow.default_payment_method,
                vipLevel: linkedRow.vip_level ?? 'VIP 1',
                creditScore: typeof linkedRow.credit_score === 'number' ? linkedRow.credit_score : 100,
                balance: typeof linkedRow.balance === 'number' ? linkedRow.balance : 0,
                accountStatus: linkedRow.account_status === 'frozen' ? 'frozen' : 'active',
                createdAt: linkedRow.created_at,
              },
            });
            return;
          }
        } else {
          phoneToStore = normalizedPhone;
        }
      }
    }

    const candidateUserId =
      cloudProfile?.linkedAccountId &&
      /^[a-zA-Z0-9_-]{8,64}$/.test(cloudProfile.linkedAccountId) &&
      !db.prepare('SELECT id FROM users WHERE id = ?').get(cloudProfile.linkedAccountId)
        ? cloudProfile.linkedAccountId
        : crypto.randomUUID();
    const resolvedName =
      cleanText(cloudProfile?.displayName ?? '', 80) || displayName;
    const resolvedPaymentMethod =
      cloudProfile?.defaultPaymentMethod &&
      ALLOWED_PAYMENT_METHODS.has(cloudProfile.defaultPaymentMethod)
        ? cloudProfile.defaultPaymentMethod
        : 'UPI (Google Pay)';
    const now = new Date().toISOString();
    const resolvedCreatedAt =
      cloudProfile?.createdAt && !Number.isNaN(Date.parse(cloudProfile.createdAt))
        ? cloudProfile.createdAt
        : now;
    const unusableSecretHash = hashPassword(crypto.randomBytes(24).toString('hex'));

    const resolvedVipLevel = cloudProfile?.vipLevel || 'VIP 1';
    const resolvedCreditScore = cloudProfile?.creditScore ?? 100;
    const resolvedBalance = cloudProfile?.balance ?? 0;
    const resolvedAccountStatus = cloudProfile?.accountStatus ?? 'active';

    const cloudCleanEmail = isSyntheticPhoneEmail(cloudProfile?.email)
      ? ''
      : cleanText(cloudProfile?.email ?? '', 120).toLowerCase();
    const resolvedEmail = email || cloudCleanEmail;

    const clientIp = getClientIp(req);
    const candidateNormalizedForCheck = !phoneToStore.startsWith('fb:') ? phoneToStore : null;

    if (!cloudProfile) {
      const regCheck = checkRegistrationAllowed(clientIp, candidateNormalizedForCheck);
      if (!regCheck.allowed) {
        res.status(403).json({
          error: regCheck.error ?? 'Registration blocked due to suspicious activity.',
          code: regCheck.code ?? 'REGISTRATION_BLOCKED',
        });
        return;
      }
    }

    db.prepare(
      `INSERT INTO users (
        id, name, email, phone, password_hash, default_payment_method,
        vip_level, credit_score, balance, account_status, firebase_uid, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      candidateUserId,
      resolvedName,
      resolvedEmail,
      phoneToStore,
      unusableSecretHash,
      resolvedPaymentMethod,
      resolvedVipLevel,
      resolvedCreditScore,
      resolvedBalance,
      resolvedAccountStatus,
      firebaseUid,
      resolvedCreatedAt
    );

    if (!cloudProfile) {
      recordSuccessfulRegistration({
        ip: clientIp,
        userId: candidateUserId,
        phone: candidateNormalizedForCheck,
      });
    }

    const token = signAuthToken(candidateUserId, phoneToStore);
    res.status(cloudProfile ? 200 : 201).json({
      token,
      user: {
        id: candidateUserId,
        name: resolvedName,
        email: resolvedEmail,
        phone: phoneToStore.startsWith('fb:') ? '' : phoneToStore,
        defaultPaymentMethod: resolvedPaymentMethod,
        vipLevel: resolvedVipLevel,
        creditScore: resolvedCreditScore,
        balance: resolvedBalance,
        accountStatus: resolvedAccountStatus,
        createdAt: resolvedCreatedAt,
      },
    });
    return;
  }

  if (phoneFromToken && row.phone.startsWith('fb:')) {
    const phoneInUse = db
      .prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
      .get(phoneFromToken, row.id) as { id: string } | undefined;
    if (!phoneInUse) {
      db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(phoneFromToken, row.id);
      row.phone = phoneFromToken;
    }
  }

  if (email && row.email !== email) {
    db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, row.id);
    row.email = email;
  }

  const accountStatus = row.account_status === 'frozen' ? 'frozen' : 'active';
  const token = signAuthToken(row.id, row.phone);
  res.json({
    token,
    user: {
      id: row.id,
      name: row.name,
      email: row.email ?? '',
      phone: row.phone.startsWith('fb:') ? '' : row.phone,
      defaultPaymentMethod: row.default_payment_method,
      vipLevel: row.vip_level ?? 'VIP 1',
      creditScore: typeof row.credit_score === 'number' ? row.credit_score : 100,
      balance: typeof row.balance === 'number' ? row.balance : 0,
      accountStatus,
      createdAt: row.created_at,
    },
  });
});

// Current Profile (allows signed-in client to observe active/frozen status)
app.get('/api/auth/me', requireTokenUser, (req: AuthedRequest, res) => {
  res.json({ user: req.authUser });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const user = req.authUser!;
  const name = cleanText(req.body?.name, 80) || user.name;
  let phone = user.phone;
  const hasPhoneUpdate = req.body?.phone !== undefined;
  if (hasPhoneUpdate) {
    const normalized = normalizeIndianPhone(req.body.phone);
    if (!normalized) {
      res.status(400).json({
        error: 'Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).',
      });
      return;
    }
    const existingPhoneOwner = db
      .prepare('SELECT id FROM users WHERE phone = ? AND id != ?')
      .get(normalized, user.id);
    if (existingPhoneOwner) {
      res.status(409).json({
        error: 'This phone number is already registered to another account.',
      });
      return;
    }
    phone = normalized;
  }

  const payment =
    req.body?.defaultPaymentMethod !== undefined
      ? cleanText(req.body.defaultPaymentMethod, 40)
      : user.defaultPaymentMethod;

  if (name.length < 2) {
    res.status(400).json({ error: 'Name must be at least 2 characters.' });
    return;
  }
  if (!ALLOWED_PAYMENT_METHODS.has(payment)) {
    res.status(400).json({ error: 'Unsupported payment method selected.' });
    return;
  }

  if (hasPhoneUpdate) {
    db.prepare(
      `UPDATE users SET name = ?, phone = ?, default_payment_method = ? WHERE id = ?`
    ).run(name, phone, payment, user.id);
  } else {
    db.prepare(
      `UPDATE users SET name = ?, default_payment_method = ? WHERE id = ?`
    ).run(name, payment, user.id);
  }

  res.json({
    user: {
      ...user,
      name,
      phone,
      defaultPaymentMethod: payment,
    },
  });
});

function mapCommissionOrderRows(userId: string, singleId?: string) {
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

app.get('/api/auth/commission-history', requireAuth, (req: AuthedRequest, res) => {
  res.json({ history: mapCommissionOrderRows(req.authUser!.id) });
});

// Claim selected package commission (40%, 50%, or 70%) into user balance and record history
app.post('/api/auth/claim-commission', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const rawPackageId = req.body?.packageId;
  const selectedPackage =
    rawPackageId === undefined
      ? getCommissionPackage('pkg1')
      : getCommissionPackage(rawPackageId);

  if (!selectedPackage) {
    res.status(400).json({ error: 'Please select a valid commission package.' });
    return;
  }

  const incoming = Array.isArray(req.body?.items) ? req.body.items : [];
  let subtotal = 0;
  let itemCount = 0;
  const verifiedItems: Array<{
    productId: string;
    code: string;
    title: string;
    unitPrice: number;
    quantity: number;
  }> = [];

  for (const entry of incoming) {
    const productId = cleanText(entry?.productId, 80);
    const qty = Number(entry?.quantity);
    const product = getProductFromDb(productId);
    if (!product || !Number.isInteger(qty) || qty <= 0 || qty > 50) continue;
    subtotal += product.price * qty;
    itemCount += qty;
    verifiedItems.push({
      productId: product.id,
      code: product.code,
      title: product.title,
      unitPrice: product.price,
      quantity: qty,
    });
  }

  if (verifiedItems.length === 0) {
    res.status(400).json({ error: 'No valid products found for commission.' });
    return;
  }

  const rawOrderAmount = req.body?.orderAmount;
  if (rawOrderAmount !== undefined && rawOrderAmount !== null && rawOrderAmount !== '') {
    const parsedOrderAmount = Number(rawOrderAmount);
    if (!Number.isFinite(parsedOrderAmount) || parsedOrderAmount <= 0 || parsedOrderAmount > 10000000) {
      res.status(400).json({ error: 'Please enter a valid order amount.' });
      return;
    }
    subtotal = Math.round(parsedOrderAmount * 100) / 100;
  }

  if (subtotal <= 0) {
    res.status(400).json({ error: 'Please enter a valid order amount.' });
    return;
  }

  const userRow = db
    .prepare('SELECT balance FROM users WHERE id = ?')
    .get(userId) as { balance: number } | undefined;
  const currentBalance =
    typeof userRow?.balance === 'number' && Number.isFinite(userRow.balance)
      ? userRow.balance
      : 0;

  if (currentBalance < subtotal) {
    res.status(400).json({ error: 'Not enough balance' });
    return;
  }

  const commissionEarned = Math.round(subtotal * selectedPackage.rate * 100) / 100;
  const nextBalance = Math.max(
    -10000000,
    Math.min(10000000, Math.round((currentBalance + commissionEarned) * 100) / 100)
  );
  const now = new Date().toISOString();
  const historyId = `CM-${crypto.randomInt(100000, 999999)}-${Date.now().toString().slice(-4)}`;

  db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(nextBalance, userId);
  db.prepare(
    `INSERT INTO commission_orders (
      id, user_id, package_id, package_title, commission_percent,
      subtotal, commission_earned, item_count, outcome, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'win', ?)`
  ).run(
    historyId,
    userId,
    selectedPackage.id,
    selectedPackage.title,
    selectedPackage.percent,
    subtotal,
    commissionEarned,
    itemCount,
    now
  );

  for (const item of verifiedItems) {
    db.prepare(
      `INSERT INTO commission_order_items (
        id, commission_order_id, product_id, product_code, product_title, unit_price, quantity
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      historyId,
      item.productId,
      item.code,
      item.title,
      item.unitPrice,
      item.quantity
    );
  }

  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);

  const notificationTitle = `${selectedPackage.percent}% Commission Credited (${selectedPackage.title})`;
  const notificationMessage = `₹${commissionEarned.toLocaleString('en-IN')} was added to your KalaKart balance.`;

  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, is_read, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`
  ).run(crypto.randomUUID(), userId, notificationTitle, notificationMessage, now);

  const historyEntry = mapCommissionOrderRows(userId, historyId)[0];

  res.json({
    commissionEarned,
    commissionPercent: selectedPackage.percent,
    balanceDelta: commissionEarned,
    user: {
      ...req.authUser!,
      balance: nextBalance,
    },
    historyEntry,
  });
});

// Addresses
app.get('/api/addresses', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, label, recipient_name, street, city, postal_code, phone, delivery_id, is_default
       FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC`
    )
    .all(req.authUser!.id) as Array<{
    id: string;
    label: string;
    recipient_name: string;
    street: string;
    city: string;
    postal_code: string;
    phone: string;
    delivery_id: string;
    is_default: number;
  }>;

  const updateDeliveryIdStmt = db.prepare(
    'UPDATE addresses SET delivery_id = ? WHERE id = ? AND user_id = ?'
  );

  res.json({
    addresses: rows.map((r) => {
      let deliveryId = r.delivery_id?.trim() ?? '';
      if (!deliveryId) {
        deliveryId = generateUniqueAddressDeliveryId();
        updateDeliveryIdStmt.run(deliveryId, r.id, req.authUser!.id);
      }
      return {
        id: r.id,
        label: r.label,
        recipientName: r.recipient_name,
        street: r.street,
        city: r.city,
        postalCode: r.postal_code,
        phone: r.phone,
        deliveryId,
        isDefault: Boolean(r.is_default),
      };
    }),
  });
});

app.post('/api/addresses', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const label = cleanText(req.body?.label, 30) || 'Home';
  const recipientName = cleanText(req.body?.recipientName, 80);
  const street = cleanText(req.body?.street, 180);
  const city = cleanText(req.body?.city, 80);
  const postalCode = cleanText(req.body?.postalCode, 16);
  const phone = cleanText(req.body?.phone, 25);
  const isDefault = Boolean(req.body?.isDefault);

  if (recipientName.length < 2 || street.length < 4 || city.length < 2 || postalCode.length < 4) {
    res.status(400).json({ error: 'Please complete recipient, street, city, and postal code.' });
    return;
  }

  const existingCountRow = db
    .prepare('SELECT COUNT(*) as count FROM addresses WHERE user_id = ?')
    .get(userId) as { count: number };
  const makeDefault = isDefault || existingCountRow.count === 0 ? 1 : 0;

  if (makeDefault === 1) {
    db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(userId);
  }

  const id = crypto.randomUUID();
  const requestedDeliveryId = cleanText(req.body?.deliveryId, 32).toUpperCase();
  const canReuseRequested =
    /^(?:KK|BD)-[A-Z0-9-]{4,24}$/.test(requestedDeliveryId) &&
    !db.prepare('SELECT id FROM addresses WHERE delivery_id = ?').get(requestedDeliveryId);
  const deliveryId = canReuseRequested
    ? requestedDeliveryId
    : generateUniqueAddressDeliveryId();
  db.prepare(
    `INSERT INTO addresses (id, user_id, label, recipient_name, street, city, postal_code, phone, delivery_id, is_default, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    label,
    recipientName,
    street,
    city,
    postalCode,
    phone,
    deliveryId,
    makeDefault,
    new Date().toISOString()
  );

  res.status(201).json({
    address: {
      id,
      label,
      recipientName,
      street,
      city,
      postalCode,
      phone,
      deliveryId,
      isDefault: makeDefault === 1,
    },
  });
});

app.patch('/api/addresses/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const addressId = cleanText(req.params.id, 64);
  const existing = db
    .prepare('SELECT id FROM addresses WHERE id = ? AND user_id = ?')
    .get(addressId, userId);

  if (!existing) {
    res.status(404).json({ error: 'Address not found.' });
    return;
  }

  if (req.body?.isDefault) {
    db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(userId);
    db.prepare('UPDATE addresses SET is_default = 1 WHERE id = ? AND user_id = ?').run(addressId, userId);
  }

  res.json({ ok: true });
});

app.delete('/api/addresses/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const addressId = cleanText(req.params.id, 64);
  const info = db
    .prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?')
    .run(addressId, userId);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Address not found.' });
    return;
  }
  res.json({ ok: true });
});

// Wishlist
app.get('/api/wishlist', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      'SELECT product_id, created_at FROM wishlist_items WHERE user_id = ? ORDER BY created_at DESC'
    )
    .all(req.authUser!.id) as Array<{ product_id: string; created_at: string }>;

  res.json({
    productIds: rows.map((r) => r.product_id),
    items: rows.map((r) => ({ productId: r.product_id, createdAt: r.created_at })),
  });
});

app.post('/api/wishlist/toggle', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const productId = cleanText(req.body?.productId, 80);
  if (!getProductFromDb(productId)) {
    res.status(400).json({ error: 'Invalid product.' });
    return;
  }

  const existing = db
    .prepare('SELECT product_id FROM wishlist_items WHERE user_id = ? AND product_id = ?')
    .get(userId, productId);

  let wishlisted = false;
  if (existing) {
    db.prepare('DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?').run(userId, productId);
    wishlisted = false;
  } else {
    db.prepare(
      'INSERT INTO wishlist_items (user_id, product_id, created_at) VALUES (?, ?, ?)'
    ).run(userId, productId, new Date().toISOString());
    wishlisted = true;
  }

  const rows = db
    .prepare(
      'SELECT product_id, created_at FROM wishlist_items WHERE user_id = ? ORDER BY created_at DESC'
    )
    .all(userId) as Array<{ product_id: string; created_at: string }>;

  res.json({
    wishlisted,
    productIds: rows.map((r) => r.product_id),
    items: rows.map((r) => ({ productId: r.product_id, createdAt: r.created_at })),
  });
});

app.post('/api/wishlist/add', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const productId = cleanText(req.body?.productId, 80);
  if (!getProductFromDb(productId)) {
    res.status(400).json({ error: 'Invalid product.' });
    return;
  }

  db.prepare(
    `INSERT INTO wishlist_items (user_id, product_id, created_at)
     VALUES (?, ?, ?)
     ON CONFLICT(user_id, product_id) DO UPDATE SET created_at = excluded.created_at`
  ).run(userId, productId, new Date().toISOString());

  const rows = db
    .prepare(
      'SELECT product_id, created_at FROM wishlist_items WHERE user_id = ? ORDER BY created_at DESC'
    )
    .all(userId) as Array<{ product_id: string; created_at: string }>;

  res.json({
    wishlisted: true,
    productIds: rows.map((r) => r.product_id),
    items: rows.map((r) => ({ productId: r.product_id, createdAt: r.created_at })),
  });
});

// Cart
function getUserCart(userId: string) {
  const rows = db
    .prepare('SELECT product_id, quantity FROM cart_items WHERE user_id = ? ORDER BY updated_at ASC')
    .all(userId) as Array<{ product_id: string; quantity: number }>;

  return rows
    .filter((r) => Boolean(getProductFromDb(r.product_id)) && r.quantity > 0)
    .map((r) => ({
      productId: r.product_id,
      quantity: r.quantity,
    }));
}

app.get('/api/cart', requireAuth, (req: AuthedRequest, res) => {
  res.json({ items: getUserCart(req.authUser!.id) });
});

app.put('/api/cart/item', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const productId = cleanText(req.body?.productId, 80);
  const rawQty = Number(req.body?.quantity);
  const quantity = Number.isInteger(rawQty) ? rawQty : -1;

  if (!getProductFromDb(productId)) {
    res.status(400).json({ error: 'Invalid product.' });
    return;
  }
  if (quantity < 0 || quantity > 50) {
    res.status(400).json({ error: 'Quantity must be between 0 and 50.' });
    return;
  }

  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?').run(userId, productId);
  } else {
    db.prepare(
      `INSERT INTO cart_items (user_id, product_id, quantity, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, product_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at`
    ).run(userId, productId, quantity, new Date().toISOString());
  }

  res.json({ items: getUserCart(userId) });
});

app.post('/api/cart/sync', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const incoming = Array.isArray(req.body?.items) ? req.body.items : [];
  const now = new Date().toISOString();

  for (const entry of incoming) {
    const productId = cleanText(entry?.productId, 80);
    const qty = Number(entry?.quantity);
    if (!getProductFromDb(productId) || !Number.isInteger(qty) || qty <= 0) continue;

    const existing = db
      .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(userId, productId) as { quantity: number } | undefined;

    const mergedQty = Math.min(50, (existing?.quantity ?? 0) + qty);
    db.prepare(
      `INSERT INTO cart_items (user_id, product_id, quantity, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, product_id) DO UPDATE SET quantity = excluded.quantity, updated_at = excluded.updated_at`
    ).run(userId, productId, mergedQty, now);
  }

  res.json({ items: getUserCart(userId) });
});

app.delete('/api/cart', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.authUser!.id);
  res.json({ items: [] });
});

// Orders
function mapOrderRows(userId: string, singleOrderId?: string) {
  const orders = (
    singleOrderId
      ? db
          .prepare('SELECT * FROM orders WHERE user_id = ? AND id = ?')
          .all(userId, singleOrderId)
      : db
          .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC')
          .all(userId)
  ) as Array<{
    id: string;
    user_id: string;
    status: string;
    subtotal: number;
    shipping: number;
    total: number;
    payment_method: string;
    shipping_name: string;
    shipping_address: string;
    courier_name: string;
    tracking_code: string;
    expected_delivery: string;
    created_at: string;
  }>;

  return orders.map((o) => {
    const items = db
      .prepare('SELECT id, product_id, product_title, unit_price, quantity FROM order_items WHERE order_id = ?')
      .all(o.id) as Array<{
      id: string;
      product_id: string;
      product_title: string;
      unit_price: number;
      quantity: number;
    }>;

    return {
      id: o.id,
      status: o.status,
      subtotal: o.subtotal,
      shipping: o.shipping,
      total: o.total,
      paymentMethod: o.payment_method,
      shippingName: o.shipping_name,
      shippingAddress: o.shipping_address,
      courierName: o.courier_name,
      trackingCode: o.tracking_code,
      expectedDelivery: o.expected_delivery,
      createdAt: o.created_at,
      items: items.map((item) => {
        const product = getProductFromDb(item.product_id);
        return {
          id: item.id,
          productId: item.product_id,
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

app.get('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  res.json({ orders: mapOrderRows(req.authUser!.id) });
});

app.get('/api/orders/:id', requireAuth, (req: AuthedRequest, res) => {
  const orderId = cleanText(req.params.id, 40);
  const orders = mapOrderRows(req.authUser!.id, orderId);
  if (orders.length === 0) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  res.json({ order: orders[0] });
});

app.post('/api/orders', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const shippingName = cleanText(req.body?.shippingName, 80);
  const shippingAddress = cleanText(req.body?.shippingAddress, 240);
  const paymentMethod = cleanText(req.body?.paymentMethod, 40);

  if (shippingName.length < 2 || shippingAddress.length < 8) {
    res.status(400).json({ error: 'Please select or enter a complete delivery address.' });
    return;
  }
  if (!ALLOWED_PAYMENT_METHODS.has(paymentMethod)) {
    res.status(400).json({ error: 'Please choose a valid payment method.' });
    return;
  }

  const cartItems = getUserCart(userId);
  if (cartItems.length === 0) {
    res.status(400).json({ error: 'Your cart is empty.' });
    return;
  }

  let subtotal = 0;
  const verifiedItems: Array<{
    productId: string;
    title: string;
    unitPrice: number;
    quantity: number;
  }> = [];

  for (const item of cartItems) {
    const product = getProductFromDb(item.productId);
    if (!product) continue;
    subtotal += product.price * item.quantity;
    verifiedItems.push({
      productId: product.id,
      title: product.title,
      unitPrice: product.price,
      quantity: item.quantity,
    });
  }

  if (verifiedItems.length === 0) {
    res.status(400).json({ error: 'No valid products found in cart.' });
    return;
  }

  const userRow = db
    .prepare('SELECT balance FROM users WHERE id = ?')
    .get(userId) as { balance: number } | undefined;
  const currentBalance =
    typeof userRow?.balance === 'number' && Number.isFinite(userRow.balance)
      ? userRow.balance
      : 0;

  if (currentBalance < subtotal) {
    res.status(400).json({ error: 'Not enough balance' });
    return;
  }

  const shipping = 0;
  const total = subtotal;
  const orderNumber = `KK-${crypto.randomInt(10000, 99999)}`;
  const requestedAddressId = cleanText(req.body?.addressId, 64);
  const addressRows = db
    .prepare(
      `SELECT id, delivery_id, street, city, postal_code, is_default
       FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    delivery_id: string;
    street: string;
    city: string;
    postal_code: string;
    is_default: number;
  }>;

  const matchedAddressForOrder =
    (requestedAddressId
      ? addressRows.find((a) => a.id === requestedAddressId)
      : undefined) ||
    addressRows.find(
      (a) =>
        shippingAddress.toLowerCase().includes(a.street.toLowerCase()) &&
        shippingAddress.toLowerCase().includes(a.postal_code.toLowerCase())
    ) ||
    addressRows[0];

  const trackingCode =
    matchedAddressForOrder?.delivery_id?.trim() ||
    `KK-${crypto.randomInt(1000000, 9999999)}`;
  const now = new Date().toISOString();
  const expectedDelivery = formatExpectedDelivery(4);

  db.prepare(
    `INSERT INTO orders (
      id, user_id, status, subtotal, shipping, total, payment_method,
      shipping_name, shipping_address, courier_name, tracking_code, expected_delivery, created_at
    ) VALUES (?, ?, 'Order Placed', ?, ?, ?, ?, ?, ?, 'Kalakart', ?, ?, ?)`
  ).run(
    orderNumber,
    userId,
    subtotal,
    shipping,
    total,
    paymentMethod,
    shippingName,
    shippingAddress,
    trackingCode,
    expectedDelivery,
    now
  );

  for (const item of verifiedItems) {
    db.prepare(
      `INSERT INTO order_items (id, order_id, product_id, product_title, unit_price, quantity)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), orderNumber, item.productId, item.title, item.unitPrice, item.quantity);
  }

  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);

  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, is_read, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`
  ).run(
    crypto.randomUUID(),
    userId,
    `Order ${orderNumber} Confirmed`,
    `Your handmade order of ₹${total.toLocaleString('en-IN')} is placed and scheduled for delivery by ${expectedDelivery}.`,
    now
  );

  const created = mapOrderRows(userId, orderNumber)[0];
  res.status(201).json({ order: created });
});

app.post('/api/orders/:id/advance', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const orderId = cleanText(req.params.id, 40);
  const existing = db
    .prepare('SELECT id, status FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId, userId) as { id: string; status: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const currentIdx = ORDER_STEPS.indexOf(existing.status as (typeof ORDER_STEPS)[number]);
  const nextStatus =
    currentIdx >= 0 && currentIdx < ORDER_STEPS.length - 1
      ? ORDER_STEPS[currentIdx + 1]
      : ORDER_STEPS[ORDER_STEPS.length - 1];

  db.prepare('UPDATE orders SET status = ? WHERE id = ? AND user_id = ?').run(
    nextStatus,
    orderId,
    userId
  );

  const updated = mapOrderRows(userId, orderId)[0];
  res.json({ order: updated });
});

interface TrackingPhotoRow {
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
}

function hydrateTrackingPhotoRows(photoRows: TrackingPhotoRow[]) {
  const resolvedUploadsDir = path.resolve(uploadsDir);
  return photoRows.map((r) => {
    const visibleUserPhone = r.user_phone.startsWith('fb:') ? '' : r.user_phone;
    const recipientPhone = r.address_phone || visibleUserPhone || '';
    const companyOrigin = r.company_origin || 'Company Storage (Jaipur)';
    let photoUrl = r.photo_url;

    const matchUpload = /^\/uploads\/([a-zA-Z0-9._-]+)$/.exec(photoUrl);
    const filename = matchUpload
      ? matchUpload[1]
      : `track-map-${r.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.svg`;
    const targetMapPath = path.resolve(resolvedUploadsDir, filename);
    if (targetMapPath.startsWith(resolvedUploadsDir + path.sep) && !fs.existsSync(targetMapPath)) {
      const svgMarkup = generateTrackingRouteMapSvg({
        trackingCode: r.tracking_code,
        checkpointStage: r.checkpoint_stage,
        companyOrigin,
        hubLocation: r.hub_location,
        courierName: r.courier_name,
        productTitle: r.product_title,
        recipientName: r.recipient_name,
        recipientPhone,
        street: r.street,
        city: r.city,
        postalCode: r.postal_code,
        capturedAt: r.captured_at,
      });
      fs.writeFileSync(targetMapPath, svgMarkup, 'utf8');
      photoUrl = `/uploads/${filename}`;
    }

    return {
      id: r.id,
      addressId: r.address_id,
      userId: r.user_id,
      trackingCode: r.tracking_code,
      checkpointStage: r.checkpoint_stage,
      companyOrigin,
      hubLocation: r.hub_location,
      courierName: r.courier_name,
      productTitle: r.product_title,
      photoUrl,
      capturedAt: r.captured_at,
      recipientName: r.recipient_name,
      recipientPhone,
      street: r.street,
      city: r.city,
      postalCode: r.postal_code,
    };
  });
}

// Get latest delivery tracking updates, photos, and bound addresses for the current user
app.get('/api/tracking/my', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const photoRows = db
    .prepare(
      `SELECT
        tp.id, tp.address_id, tp.user_id, tp.tracking_code, tp.checkpoint_stage,
        tp.company_origin, tp.hub_location, tp.courier_name, tp.product_title, tp.photo_url, tp.captured_at,
        a.recipient_name, a.phone AS address_phone, u.phone AS user_phone, a.street, a.city, a.postal_code
      FROM tracking_photos tp
      INNER JOIN addresses a ON a.id = tp.address_id
      INNER JOIN users u ON u.id = tp.user_id
      WHERE tp.user_id = ?
      ORDER BY tp.captured_at DESC
      LIMIT 25`
    )
    .all(userId) as unknown as TrackingPhotoRow[];

  const photos = hydrateTrackingPhotoRows(photoRows);
  const latestPhoto = photos[0] ?? null;
  const latestOrders = mapOrderRows(userId);

  const addressRows = db
    .prepare(
      `SELECT id, label, recipient_name, street, city, postal_code, phone, delivery_id, is_default
       FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    label: string;
    recipient_name: string;
    street: string;
    city: string;
    postal_code: string;
    phone: string;
    delivery_id: string;
    is_default: number;
  }>;

  const primaryAddress =
    (latestPhoto ? addressRows.find((a) => a.id === latestPhoto.addressId) : undefined) ??
    addressRows[0] ??
    null;

  res.json({
    deliveryId: latestPhoto?.trackingCode || primaryAddress?.delivery_id || latestOrders[0]?.trackingCode || '',
    photo: latestPhoto,
    photos,
    order: latestOrders[0] ?? null,
    address: primaryAddress
      ? {
          id: primaryAddress.id,
          label: primaryAddress.label,
          recipientName: primaryAddress.recipient_name,
          street: primaryAddress.street,
          city: primaryAddress.city,
          postalCode: primaryAddress.postal_code,
          phone: primaryAddress.phone,
          deliveryId: primaryAddress.delivery_id,
          isDefault: Boolean(primaryAddress.is_default),
        }
      : null,
  });
});

// Lookup Delivery Tracking details & backend-generated map photo by Delivery ID
app.get('/api/tracking/lookup', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const deliveryId = cleanText(req.query.deliveryId, 64);
  if (deliveryId.length < 2) {
    res.status(400).json({ error: 'Please enter a valid Delivery ID.' });
    return;
  }

  const orderById = db
    .prepare(
      `SELECT id, tracking_code, shipping_address FROM orders
       WHERE user_id = ? AND (LOWER(TRIM(id)) = LOWER(?) OR LOWER(TRIM(tracking_code)) = LOWER(?))
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId, deliveryId, deliveryId) as
    | { id: string; tracking_code: string; shipping_address: string }
    | undefined;

  let addressByDeliveryId = db
    .prepare(
      `SELECT id, label, recipient_name, street, city, postal_code, phone, delivery_id, is_default
       FROM addresses
       WHERE user_id = ? AND LOWER(TRIM(delivery_id)) = LOWER(?)
       ORDER BY is_default DESC, created_at DESC LIMIT 1`
    )
    .get(userId, deliveryId) as
    | {
        id: string;
        label: string;
        recipient_name: string;
        street: string;
        city: string;
        postal_code: string;
        phone: string;
        delivery_id: string;
        is_default: number;
      }
    | undefined;

  if (!addressByDeliveryId && orderById) {
    const userAddrs = db
      .prepare(
        `SELECT id, label, recipient_name, street, city, postal_code, phone, delivery_id, is_default
         FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC`
      )
      .all(userId) as Array<{
      id: string;
      label: string;
      recipient_name: string;
      street: string;
      city: string;
      postal_code: string;
      phone: string;
      delivery_id: string;
      is_default: number;
    }>;
    const shipLower = orderById.shipping_address.toLowerCase();
    addressByDeliveryId =
      userAddrs.find(
        (a) =>
          shipLower.includes(a.street.toLowerCase()) &&
          shipLower.includes(a.postal_code.toLowerCase())
      ) ||
      userAddrs.find((a) => a.delivery_id.toLowerCase() === orderById.tracking_code.toLowerCase()) ||
      userAddrs[0];
  }

  const resolvedOrderTrackingCode = orderById?.tracking_code ?? '';
  const resolvedAddressId = addressByDeliveryId?.id ?? '';

  const photoRows = db
    .prepare(
      `SELECT
        tp.id, tp.address_id, tp.user_id, tp.tracking_code, tp.checkpoint_stage,
        tp.company_origin, tp.hub_location, tp.courier_name, tp.product_title, tp.photo_url, tp.captured_at,
        a.recipient_name, a.phone AS address_phone, u.phone AS user_phone, a.street, a.city, a.postal_code
      FROM tracking_photos tp
      INNER JOIN addresses a ON a.id = tp.address_id
      INNER JOIN users u ON u.id = tp.user_id
      WHERE tp.user_id = ?
        AND (
          LOWER(TRIM(tp.tracking_code)) = LOWER(?)
          OR LOWER(TRIM(tp.id)) = LOWER(?)
          OR (? != '' AND LOWER(TRIM(tp.tracking_code)) = LOWER(?))
          OR (? != '' AND tp.address_id = ?)
        )
      ORDER BY tp.captured_at DESC
      LIMIT 20`
    )
    .all(
      userId,
      deliveryId,
      deliveryId,
      resolvedOrderTrackingCode,
      resolvedOrderTrackingCode,
      resolvedAddressId,
      resolvedAddressId
    ) as unknown as TrackingPhotoRow[];

  const photos = hydrateTrackingPhotoRows(photoRows);
  const matchedOrder = orderById ? mapOrderRows(userId, orderById.id)[0] ?? null : null;
  const matchedAddress = addressByDeliveryId
    ? {
        id: addressByDeliveryId.id,
        label: addressByDeliveryId.label,
        recipientName: addressByDeliveryId.recipient_name,
        street: addressByDeliveryId.street,
        city: addressByDeliveryId.city,
        postalCode: addressByDeliveryId.postal_code,
        phone: addressByDeliveryId.phone,
        deliveryId: addressByDeliveryId.delivery_id,
        isDefault: Boolean(addressByDeliveryId.is_default),
      }
    : null;

  if (photos.length === 0 && !matchedOrder && !matchedAddress) {
    res.status(404).json({ error: 'No delivery details found for that Delivery ID.' });
    return;
  }

  res.json({
    deliveryId,
    photo: photos[0] ?? null,
    photos,
    order: matchedOrder,
    address: matchedAddress,
  });
});

// Notifications (only completed orders, deposit payments, and withdrawal payments)
function isAllowedNotificationTitle(title: string): boolean {
  const t = title.trim();
  return (
    /^Order .+ Confirmed$/i.test(t) ||
    /Commission Credited/i.test(t) ||
    /^Deposit Payment Received/i.test(t) ||
    /^Withdrawal Request (Submitted|Approved|Rejected)$/i.test(t)
  );
}

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, title, message, is_read, created_at
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
    )
    .all(req.authUser!.id) as Array<{
    id: string;
    title: string;
    message: string;
    is_read: number;
    created_at: string;
  }>;

  res.json({
    notifications: rows
      .filter((r) => isAllowedNotificationTitle(r.title))
      .slice(0, 20)
      .map((r) => ({
        id: r.id,
        title: r.title,
        message: r.message,
        isRead: Boolean(r.is_read),
        createdAt: r.created_at,
      })),
  });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.authUser!.id);
  res.json({ ok: true });
});

// Withdrawals
const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

function maskAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\D/g, '');
  if (digits.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(8, Math.max(4, digits.length - 4)))}${digits.slice(-4)}`;
}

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

app.get('/api/withdrawals/my', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT id, bank_name, account_holder_name, account_number, ifsc_code, status, admin_note, created_at, updated_at
       FROM withdrawal_requests
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 30`
    )
    .all(req.authUser!.id) as Array<{
    id: string;
    bank_name: string;
    account_holder_name: string;
    account_number: string;
    ifsc_code: string;
    status: string;
    admin_note: string;
    created_at: string;
    updated_at: string;
  }>;

  res.json({
    requests: rows.map((r) => ({
      id: r.id,
      bankName: r.bank_name,
      accountHolderName: r.account_holder_name,
      accountNumberMasked: maskAccountNumber(r.account_number),
      ifscCode: r.ifsc_code,
      status: r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending',
      adminNote: r.admin_note ?? '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

app.post('/api/withdrawals', sensitiveActionLimiter, requireAuth, async (req: AuthedRequest, res) => {
  const userId = req.authUser!.id;
  const bankName = cleanText(req.body?.bankName, 100);
  const accountHolderName = cleanText(req.body?.accountHolderName, 100);
  const rawAccountNumber = typeof req.body?.accountNumber === 'string' ? req.body.accountNumber : '';
  const accountNumber = rawAccountNumber.replace(/[\s-]/g, '').slice(0, 32);
  const ifscCode = cleanText(req.body?.ifscCode, 16).toUpperCase();
  const withdrawalCode =
    typeof req.body?.withdrawalCode === 'string' ? req.body.withdrawalCode.trim() : '';

  if (bankName.length < 2) {
    res.status(400).json({ error: 'Please enter a valid bank name.' });
    return;
  }
  if (accountHolderName.length < 2) {
    res.status(400).json({ error: 'Please enter the account holder name.' });
    return;
  }
  if (!/^\d{6,24}$/.test(accountNumber)) {
    res.status(400).json({ error: 'Please enter a valid account number (6 to 24 digits).' });
    return;
  }
  if (!IFSC_PATTERN.test(ifscCode)) {
    res.status(400).json({ error: 'Please enter a valid 11-character IFSC code (e.g., SBIN0001234).' });
    return;
  }
  if (!withdrawalCode || withdrawalCode.length > 64) {
    res.status(400).json({ error: 'Withdrawal code is required to submit a withdrawal request.' });
    return;
  }

  const envCode = getEnvWithdrawalCode();
  const storedHash = getStoredWithdrawalCodeHash();
  if (!envCode && !storedHash) {
    res.status(403).json({
      error: 'Withdrawal code is not available yet. Please contact customer service to obtain your withdrawal code.',
    });
    return;
  }

  const codeCheck = envCode
    ? verifyFixedSecret(withdrawalCode, envCode)
    : storedHash
      ? await verifyPasswordAsync(withdrawalCode, storedHash)
      : false;

  if (codeCheck === 'busy') {
    res.setHeader('Retry-After', '5');
    res.status(503).json({ error: 'Server is busy handling traffic. Please retry shortly.' });
    return;
  }

  if (!codeCheck) {
    res.status(403).json({
      error: 'Invalid withdrawal code. Please check your withdrawal code and try again.',
    });
    return;
  }

  const requestId = `WD-${crypto.randomInt(100000, 999999)}${crypto.randomInt(10, 99)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO withdrawal_requests (
      id, user_id, bank_name, account_holder_name, account_number, ifsc_code, status, admin_note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)`
  ).run(requestId, userId, bankName, accountHolderName, accountNumber, ifscCode, now, now);

  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, is_read, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`
  ).run(
    crypto.randomUUID(),
    userId,
    'Withdrawal Request Submitted',
    `Request ${requestId} for ${bankName} (${maskAccountNumber(accountNumber)}) is pending review by the financial department.`,
    now
  );

  res.status(201).json({
    message:
      'your request for payment withdrawal successfully, Please wait for financial department approved and process to your account',
    request: {
      id: requestId,
      bankName,
      accountHolderName,
      accountNumberMasked: maskAccountNumber(accountNumber),
      ifscCode,
      status: 'pending',
      adminNote: '',
      createdAt: now,
      updatedAt: now,
    },
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Safe global error handler: returns clean JSON for malformed/oversized payloads without leaking stack traces
  app.use(
    (
      err: { status?: number; type?: string; message?: string },
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        res.status(413).json({ error: 'Request payload is too large.' });
        return;
      }
      const errStatus = err?.status;
      if (err instanceof SyntaxError && errStatus === 400) {
        res.status(400).json({ error: 'Invalid JSON payload.' });
        return;
      }
      if (req.path.startsWith('/api/')) {
        res.status(500).json({ error: 'An unexpected server error occurred.' });
        return;
      }
      res.status(500).send('Internal server error');
    }
  );

  if (!isProd) {
    const enableHmr =
      process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    const viteReady = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: enableHmr,
          ws: enableHmr ? undefined : false,
        },
        appType: 'spa',
      })
    );

    app.use(async (req, res, next) => {
      try {
        const vite = await viteReady;
        // Vite 8's dev client unconditionally calls transport.connect() in
        // middleware mode even when hmr/ws are false, which throws
        // "WebSocket closed without opened." when no HMR server is attached.
        if (!enableHmr && req.method === 'GET' && req.path === '/@vite/client') {
          delete req.headers['if-none-match'];
          delete req.headers['if-modified-since'];
          const origSetHeader = res.setHeader.bind(res);
          const origWrite = res.write.bind(res);
          const origEnd = res.end.bind(res);
          const chunks: Buffer[] = [];
          res.setHeader = ((name: string, value: number | string | readonly string[]) => {
            const lower = name.toLowerCase();
            if (lower === 'content-length' || lower === 'etag') {
              return res;
            }
            return origSetHeader(name, value);
          }) as typeof res.setHeader;
          res.write = ((chunk: unknown, encoding?: unknown) => {
            if (chunk) {
              chunks.push(
                Buffer.isBuffer(chunk)
                  ? chunk
                  : Buffer.from(
                      String(chunk),
                      typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8'
                    )
              );
            }
            return true;
          }) as typeof res.write;
          res.end = ((chunk?: unknown, encodingOrCb?: unknown, maybeCb?: unknown) => {
            if (chunk && typeof chunk !== 'function') {
              chunks.push(
                Buffer.isBuffer(chunk)
                  ? chunk
                  : Buffer.from(
                      String(chunk),
                      typeof encodingOrCb === 'string'
                        ? (encodingOrCb as BufferEncoding)
                        : 'utf8'
                    )
              );
            }
            res.setHeader = origSetHeader;
            res.write = origWrite;
            res.end = origEnd;
            const cb =
              typeof chunk === 'function'
                ? chunk
                : typeof encodingOrCb === 'function'
                  ? encodingOrCb
                  : typeof maybeCb === 'function'
                    ? maybeCb
                    : undefined;
            if (res.statusCode === 304) {
              return cb ? origEnd(cb as () => void) : origEnd();
            }
            const body = Buffer.concat(chunks).toString('utf8');
            const patched = body
              .replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR WebSocket disabled in middleware mode */'
              )
              .replace(
                'else throw new SendBeforeConnectError("send was called before connect");',
                'else return;'
              );
            const out = Buffer.from(patched, 'utf8');
            origSetHeader('Content-Length', out.byteLength);
            return cb ? origEnd(out, cb as () => void) : origEnd(out);
          }) as typeof res.end;
        }
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`KalaKart server listening on http://0.0.0.0:${PORT}`);
  });

  // Slowloris and hung-connection protection
  server.keepAliveTimeout = 5000;
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
  server.maxHeadersCount = 60;
  server.maxRequestsPerSocket = 100;

  server.on('error', (err) => {
    console.error('Failed to start KalaKart server:', err);
    process.exit(1);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KalaKart server:', err);
  process.exit(1);
});
