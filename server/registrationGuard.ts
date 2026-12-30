import crypto from 'node:crypto';
import { db } from './db.ts';

const ATTEMPT_WINDOW_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_IP_BAN_THRESHOLD = 2;

export interface RegistrationCheckResult {
  allowed: boolean;
  code?:
    | 'IP_BLOCKED'
    | 'IP_ALREADY_REGISTERED'
    | 'SIMILAR_PHONE_BLOCKED'
    | 'PHONE_BLOCKED';
  error?: string;
}

export function extractIndianPhonePrefixes(normalizedPhone: string | null | undefined): {
  phone: string;
  prefix9: string;
  prefix8: string;
} | null {
  if (!normalizedPhone) return null;
  const match = /^\+91([6-9]\d{9})$/.exec(normalizedPhone.trim());
  if (!match) return null;
  const national = match[1];
  return {
    phone: `+91${national}`,
    prefix9: national.slice(0, 9),
    prefix8: national.slice(0, 8),
  };
}

function normalizeIpKey(rawIp: string | null | undefined): string {
  const cleaned = (rawIp ?? '').trim();
  if (!cleaned) return 'unknown';
  return cleaned.startsWith('::ffff:') ? cleaned.slice(7) : cleaned;
}

function isKeyBlocked(key: string): boolean {
  const row = db
    .prepare('SELECT key FROM blocked_registrations WHERE key = ?')
    .get(key) as { key: string } | undefined;
  return Boolean(row);
}

export function isIpBlockedFromApp(rawIp: string): boolean {
  const ip = normalizeIpKey(rawIp);
  if (!ip || ip === 'unknown') return false;
  return isKeyBlocked(`ip:${ip}`);
}

export function blockRegistrationKey(
  kind: 'ip' | 'phone' | 'phone_prefix',
  value: string,
  reason: string
): void {
  const safeValue = value.trim();
  if (!safeValue) return;
  const key = `${kind}:${safeValue}`;
  db.prepare(
    `INSERT OR REPLACE INTO blocked_registrations (key, kind, reason, blocked_at)
     VALUES (?, ?, ?, ?)`
  ).run(key, kind, reason.slice(0, 240), new Date().toISOString());
}

export function logRegistrationAttempt(params: {
  ip: string;
  phone?: string | null;
  outcome: string;
}): void {
  const ip = normalizeIpKey(params.ip);
  const prefixes = extractIndianPhonePrefixes(params.phone);
  const nowIso = new Date().toISOString();

  db.prepare(
    `INSERT INTO registration_attempts (id, ip, phone, prefix9, prefix8, outcome, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    ip,
    prefixes?.phone ?? '',
    prefixes?.prefix9 ?? '',
    prefixes?.prefix8 ?? '',
    params.outcome.slice(0, 64),
    nowIso
  );

  // Opportunistically prune old attempt logs (> 7 days) so SQLite stays compact
  if (crypto.randomInt(0, 20) === 0) {
    const cutoffIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare('DELETE FROM registration_attempts WHERE created_at < ?').run(cutoffIso);
  }
}

/**
 * Enforces strict anti-spam registration rules:
 * 1. Blocks previously banned IPs, phones, and sequential phone prefixes.
 * 2. Enforces strictly ONE registered account per IP address.
 * 3. Detects and blocks sequential phone number abuse (changing the last 1–2 digits).
 */
export function checkRegistrationAllowed(
  rawIp: string,
  normalizedPhone: string | null | undefined
): RegistrationCheckResult {
  const ip = normalizeIpKey(rawIp);
  const prefixes = extractIndianPhonePrefixes(normalizedPhone);
  const windowCutoff = new Date(Date.now() - ATTEMPT_WINDOW_MS).toISOString();

  // 1. Check if this IP is already blocked for spamming
  if (ip !== 'unknown' && isKeyBlocked(`ip:${ip}`)) {
    return {
      allowed: false,
      code: 'IP_BLOCKED',
      error: 'This IP address has been blocked from registering due to spam or suspicious activity.',
    };
  }

  // 2. Check if this phone number or its prefix is blocked
  if (prefixes) {
    if (isKeyBlocked(`phone:${prefixes.phone}`)) {
      return {
        allowed: false,
        code: 'PHONE_BLOCKED',
        error: 'This phone number has been blocked from registering.',
      };
    }
    if (
      isKeyBlocked(`phone_prefix:${prefixes.prefix9}`) ||
      isKeyBlocked(`phone_prefix:${prefixes.prefix8}`)
    ) {
      blockRegistrationKey(
        'ip',
        ip,
        `Attempted registration with blocked phone prefix ${prefixes.prefix9}`
      );
      return {
        allowed: false,
        code: 'SIMILAR_PHONE_BLOCKED',
        error:
          'Registration blocked due to repeated similar phone number attempts. Only one account is allowed.',
      };
    }
  }

  // 3. Enforce ONE account per IP address
  if (ip !== 'unknown') {
    const existingIpReg = db
      .prepare('SELECT user_id, phone FROM registration_ips WHERE ip = ?')
      .get(ip) as { user_id: string; phone: string } | undefined;

    if (existingIpReg) {
      const repeatCountRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM registration_attempts
           WHERE ip = ? AND outcome IN ('ip_duplicate', 'similar_phone_blocked') AND created_at >= ?`
        )
        .get(ip, windowCutoff) as { cnt: number };

      logRegistrationAttempt({
        ip,
        phone: prefixes?.phone ?? '',
        outcome: 'ip_duplicate',
      });

      // If someone keeps hammering registration from the same IP, ban the IP completely
      if (repeatCountRow.cnt + 1 >= DUPLICATE_IP_BAN_THRESHOLD) {
        blockRegistrationKey(
          'ip',
          ip,
          'Repeated registration spam from an IP that already owns an account'
        );
        return {
          allowed: false,
          code: 'IP_BLOCKED',
          error:
            'This IP address has been blocked due to repeated registration attempts. Only one account is allowed per IP.',
        };
      }

      return {
        allowed: false,
        code: 'IP_ALREADY_REGISTERED',
        error:
          'Only one account can be registered per IP address. Please sign in to your existing account.',
      };
    }
  }

  // 4. Detect last-digit-change / similar phone number spam
  if (prefixes) {
    // 4a. Check against already registered accounts in users table (same first 9 digits, different last digit)
    const similarExisting = db
      .prepare(
        `SELECT phone FROM users
         WHERE phone LIKE '+91%'
           AND LENGTH(phone) = 13
           AND SUBSTR(phone, 4, 9) = ?
           AND phone != ?
         LIMIT 1`
      )
      .get(prefixes.prefix9, prefixes.phone) as { phone: string } | undefined;

    if (similarExisting) {
      logRegistrationAttempt({
        ip,
        phone: prefixes.phone,
        outcome: 'similar_phone_blocked',
      });
      blockRegistrationKey(
        'phone_prefix',
        prefixes.prefix9,
        `Similar phone number detected against existing account (${prefixes.prefix9}*)`
      );
      blockRegistrationKey(
        'ip',
        ip,
        `Attempted registration with sequential phone number (${prefixes.prefix9}*)`
      );
      return {
        allowed: false,
        code: 'SIMILAR_PHONE_BLOCKED',
        error:
          'Registration blocked: a very similar phone number is already registered. Only one account is allowed.',
      };
    }

    // 4b. Check recent registration attempts for same first 9 digits with a different phone number
    const recentSamePrefix9 = db
      .prepare(
        `SELECT COUNT(DISTINCT phone) AS distinct_phones FROM registration_attempts
         WHERE prefix9 = ? AND phone != '' AND phone != ? AND created_at >= ?`
      )
      .get(prefixes.prefix9, prefixes.phone, windowCutoff) as { distinct_phones: number };

    if (recentSamePrefix9.distinct_phones >= 1) {
      logRegistrationAttempt({
        ip,
        phone: prefixes.phone,
        outcome: 'similar_phone_blocked',
      });
      blockRegistrationKey(
        'phone_prefix',
        prefixes.prefix9,
        `Multiple attempts changing last digit of phone (${prefixes.prefix9}*)`
      );
      blockRegistrationKey(
        'ip',
        ip,
        `Spam registration changing last digit of phone (${prefixes.prefix9}*)`
      );
      return {
        allowed: false,
        code: 'SIMILAR_PHONE_BLOCKED',
        error:
          'Registration blocked: suspicious repeated phone number pattern detected.',
      };
    }

    // 4c. Check recent registration attempts for same first 8 digits (last 2 digits rotating)
    const recentSamePrefix8 = db
      .prepare(
        `SELECT COUNT(DISTINCT phone) AS distinct_phones FROM registration_attempts
         WHERE prefix8 = ? AND phone != '' AND phone != ? AND created_at >= ?`
      )
      .get(prefixes.prefix8, prefixes.phone, windowCutoff) as { distinct_phones: number };

    if (recentSamePrefix8.distinct_phones >= 2) {
      logRegistrationAttempt({
        ip,
        phone: prefixes.phone,
        outcome: 'similar_phone_blocked',
      });
      blockRegistrationKey(
        'phone_prefix',
        prefixes.prefix8,
        `Multiple attempts rotating last 2 digits of phone (${prefixes.prefix8}**)`
      );
      blockRegistrationKey(
        'ip',
        ip,
        `Spam registration rotating last 2 digits of phone (${prefixes.prefix8}**)`
      );
      return {
        allowed: false,
        code: 'SIMILAR_PHONE_BLOCKED',
        error:
          'Registration blocked: suspicious sequential phone number pattern detected.',
      };
    }
  }

  return { allowed: true };
}

/**
 * Persists a successful new account registration's IP so the same IP cannot
 * register another account later (even after server restarts).
 */
export function recordSuccessfulRegistration(params: {
  ip: string;
  userId: string;
  phone?: string | null;
}): void {
  const ip = normalizeIpKey(params.ip);
  const prefixes = extractIndianPhonePrefixes(params.phone);
  const nowIso = new Date().toISOString();

  if (ip !== 'unknown') {
    db.prepare(
      `INSERT OR IGNORE INTO registration_ips (ip, user_id, phone, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(ip, params.userId, prefixes?.phone ?? '', nowIso);
  }

  logRegistrationAttempt({
    ip,
    phone: prefixes?.phone ?? '',
    outcome: 'registered',
  });
}

export function listBlockedRegistrations() {
  return db
    .prepare(
      `SELECT key, kind, reason, blocked_at
       FROM blocked_registrations
       ORDER BY blocked_at DESC
       LIMIT 200`
    )
    .all() as Array<{
    key: string;
    kind: string;
    reason: string;
    blocked_at: string;
  }>;
}

export function listRegistrationIps() {
  return db
    .prepare(
      `SELECT ip, user_id, phone, created_at
       FROM registration_ips
       ORDER BY created_at DESC
       LIMIT 500`
    )
    .all() as Array<{
    ip: string;
    user_id: string;
    phone: string;
    created_at: string;
  }>;
}

export function upsertBlockedRegistration(entry: {
  key: string;
  kind: 'ip' | 'phone' | 'phone_prefix';
  reason: string;
  blockedAt: string;
}): boolean {
  const safeKey = entry.key.trim().slice(0, 200);
  if (!safeKey) return false;
  if (
    entry.kind !== 'ip' &&
    entry.kind !== 'phone' &&
    entry.kind !== 'phone_prefix'
  ) {
    return false;
  }
  const existing = db
    .prepare('SELECT key FROM blocked_registrations WHERE key = ?')
    .get(safeKey) as { key: string } | undefined;
  if (existing) return false;
  db.prepare(
    `INSERT INTO blocked_registrations (key, kind, reason, blocked_at)
     VALUES (?, ?, ?, ?)`
  ).run(
    safeKey,
    entry.kind,
    entry.reason.trim().slice(0, 240),
    entry.blockedAt.trim().slice(0, 40) || new Date().toISOString()
  );
  return true;
}

export function upsertRegistrationIp(entry: {
  ip: string;
  userId: string;
  phone: string;
  createdAt: string;
}): boolean {
  const safeIp = normalizeIpKey(entry.ip).slice(0, 80);
  if (!safeIp || safeIp === 'unknown') return false;
  const existing = db
    .prepare('SELECT ip FROM registration_ips WHERE ip = ?')
    .get(safeIp) as { ip: string } | undefined;
  if (existing) return false;
  db.prepare(
    `INSERT INTO registration_ips (ip, user_id, phone, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(
    safeIp,
    entry.userId.trim().slice(0, 128),
    entry.phone.trim().slice(0, 20),
    entry.createdAt.trim().slice(0, 40) || new Date().toISOString()
  );
  return true;
}

export function unblockRegistrationKey(key: string): boolean {
  const result = db
    .prepare('DELETE FROM blocked_registrations WHERE key = ?')
    .run(key.trim());
  return Number(result.changes) > 0;
}
