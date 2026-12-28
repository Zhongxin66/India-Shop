import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PRODUCTS } from '../src/shared/catalog.ts';
import { normalizeIndianPhone } from '../src/shared/phone.ts';

const dataDir = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const uploadsDir = path.join(dataDir, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const dbPath = path.join(dataDir, 'kalakart.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA busy_timeout = 5000;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    default_payment_method TEXT NOT NULL DEFAULT 'UPI (Google Pay)',
    vip_level TEXT NOT NULL DEFAULT 'VIP 1',
    credit_score INTEGER NOT NULL DEFAULT 100,
    balance REAL NOT NULL DEFAULT 0,
    account_status TEXT NOT NULL DEFAULT 'active',
    order_outcome_mode TEXT NOT NULL DEFAULT 'win',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    price INTEGER NOT NULL,
    original_price INTEGER,
    discount_label TEXT,
    rating REAL NOT NULL DEFAULT 4.8,
    review_count INTEGER NOT NULL DEFAULT 0,
    artisan TEXT NOT NULL,
    origin TEXT NOT NULL,
    description TEXT NOT NULL,
    materials TEXT NOT NULL,
    dimensions TEXT NOT NULL,
    featured INTEGER NOT NULL DEFAULT 0,
    wishlist_only INTEGER NOT NULL DEFAULT 0,
    image TEXT,
    svg_key TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS addresses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    delivery_id TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL,
    recipient_name TEXT NOT NULL,
    street TEXT NOT NULL,
    city TEXT NOT NULL,
    postal_code TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tracking_photos (
    id TEXT PRIMARY KEY,
    address_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    tracking_code TEXT NOT NULL,
    checkpoint_stage TEXT NOT NULL,
    company_origin TEXT NOT NULL DEFAULT 'KalaKart Fulfillment HQ, Jaipur',
    hub_location TEXT NOT NULL,
    courier_name TEXT NOT NULL,
    product_title TEXT NOT NULL,
    photo_url TEXT NOT NULL,
    captured_at TEXT NOT NULL,
    FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS wishlist_items (
    user_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS cart_items (
    user_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    status TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    shipping INTEGER NOT NULL,
    total INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    shipping_name TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    courier_name TEXT NOT NULL,
    tracking_code TEXT NOT NULL,
    expected_delivery TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_title TEXT NOT NULL,
    unit_price INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS commission_orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    package_id TEXT NOT NULL,
    package_title TEXT NOT NULL,
    commission_percent REAL NOT NULL,
    subtotal REAL NOT NULL,
    commission_earned REAL NOT NULL,
    item_count INTEGER NOT NULL,
    outcome TEXT NOT NULL DEFAULT 'win',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS commission_order_items (
    id TEXT PRIMARY KEY,
    commission_order_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_code TEXT NOT NULL,
    product_title TEXT NOT NULL,
    unit_price INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    FOREIGN KEY (commission_order_id) REFERENCES commission_orders(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS withdrawal_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    bank_name TEXT NOT NULL,
    account_holder_name TEXT NOT NULL,
    account_number TEXT NOT NULL,
    ifsc_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    admin_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS registration_ips (
    ip TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS registration_attempts (
    id TEXT PRIMARY KEY,
    ip TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    prefix9 TEXT NOT NULL DEFAULT '',
    prefix8 TEXT NOT NULL DEFAULT '',
    outcome TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_reg_attempts_ip_time
    ON registration_attempts(ip, created_at);
  CREATE INDEX IF NOT EXISTS idx_reg_attempts_prefix9_time
    ON registration_attempts(prefix9, created_at);
  CREATE INDEX IF NOT EXISTS idx_reg_attempts_prefix8_time
    ON registration_attempts(prefix8, created_at);

  CREATE TABLE IF NOT EXISTS blocked_registrations (
    key TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    reason TEXT NOT NULL,
    blocked_at TEXT NOT NULL
  );
`);

const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
const existingColNames = new Set(userColumns.map((c) => c.name));

if (!existingColNames.has('vip_level')) {
  db.exec(`ALTER TABLE users ADD COLUMN vip_level TEXT NOT NULL DEFAULT 'VIP 1';`);
}
if (!existingColNames.has('credit_score')) {
  db.exec(`ALTER TABLE users ADD COLUMN credit_score INTEGER NOT NULL DEFAULT 100;`);
}
if (!existingColNames.has('balance')) {
  db.exec(`ALTER TABLE users ADD COLUMN balance REAL NOT NULL DEFAULT 0;`);
}
if (!existingColNames.has('account_status')) {
  db.exec(`ALTER TABLE users ADD COLUMN account_status TEXT NOT NULL DEFAULT 'active';`);
}
if (!existingColNames.has('firebase_uid')) {
  db.exec(`ALTER TABLE users ADD COLUMN firebase_uid TEXT;`);
}
if (!existingColNames.has('order_outcome_mode')) {
  db.exec(`ALTER TABLE users ADD COLUMN order_outcome_mode TEXT NOT NULL DEFAULT 'win';`);
}

const commissionOrderColumns = db
  .prepare('PRAGMA table_info(commission_orders)')
  .all() as Array<{ name: string }>;
const existingCommissionOrderColNames = new Set(commissionOrderColumns.map((c) => c.name));
if (!existingCommissionOrderColNames.has('outcome')) {
  db.exec(`ALTER TABLE commission_orders ADD COLUMN outcome TEXT NOT NULL DEFAULT 'win';`);
}

const addressColumns = db.prepare('PRAGMA table_info(addresses)').all() as Array<{ name: string }>;
const existingAddressColNames = new Set(addressColumns.map((c) => c.name));
if (!existingAddressColNames.has('delivery_id')) {
  db.exec(`ALTER TABLE addresses ADD COLUMN delivery_id TEXT NOT NULL DEFAULT '';`);
}

const addressesMissingDeliveryId = db
  .prepare("SELECT id FROM addresses WHERE delivery_id IS NULL OR TRIM(delivery_id) = ''")
  .all() as Array<{ id: string }>;
for (const row of addressesMissingDeliveryId) {
  let candidate = `KK-${crypto.randomInt(1000000, 9999999)}`;
  while (
    db.prepare('SELECT id FROM addresses WHERE delivery_id = ?').get(candidate)
  ) {
    candidate = `KK-${crypto.randomInt(1000000, 9999999)}`;
  }
  db.prepare('UPDATE addresses SET delivery_id = ? WHERE id = ?').run(candidate, row.id);
}

// Migrate legacy email-unique users table to phone-unique users table if needed
const usersTableSqlRow = db
  .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'")
  .get() as { sql: string } | undefined;
const needsUsersPhoneMigration =
  Boolean(usersTableSqlRow?.sql) &&
  (/email\s+TEXT\s+UNIQUE/i.test(usersTableSqlRow!.sql) ||
    !/phone\s+TEXT\s+UNIQUE/i.test(usersTableSqlRow!.sql));

if (needsUsersPhoneMigration) {
  const existingUsers = db
    .prepare(
      `SELECT id, name, email, phone, password_hash, default_payment_method, vip_level, credit_score, balance, account_status, created_at
       FROM users`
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
    created_at: string;
  }>;

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN;');
  try {
    db.exec(`
      CREATE TABLE users_migrated (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        phone TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        default_payment_method TEXT NOT NULL DEFAULT 'UPI (Google Pay)',
        vip_level TEXT NOT NULL DEFAULT 'VIP 1',
        credit_score INTEGER NOT NULL DEFAULT 100,
        balance REAL NOT NULL DEFAULT 0,
        account_status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL
      );
    `);

    const seenPhones = new Set<string>();
    const insertMigrated = db.prepare(`
      INSERT INTO users_migrated (
        id, name, email, phone, password_hash, default_payment_method,
        vip_level, credit_score, balance, account_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const row of existingUsers) {
      const normalized = normalizeIndianPhone(row.phone);
      let safePhone = normalized ?? (row.phone ? row.phone.trim() : '');
      if (!safePhone || seenPhones.has(safePhone)) {
        safePhone = `legacy-${row.id}`;
      }
      seenPhones.add(safePhone);

      insertMigrated.run(
        row.id,
        row.name,
        row.email ?? '',
        safePhone,
        row.password_hash,
        row.default_payment_method ?? 'UPI (Google Pay)',
        row.vip_level ?? 'VIP 1',
        typeof row.credit_score === 'number' ? row.credit_score : 100,
        typeof row.balance === 'number' ? row.balance : 0,
        row.account_status === 'frozen' ? 'frozen' : 'active',
        row.created_at
      );
    }

    db.exec('DROP TABLE users;');
    db.exec('ALTER TABLE users_migrated RENAME TO users;');
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique ON users(phone);');
db.exec(
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid_unique ON users(firebase_uid) WHERE firebase_uid IS NOT NULL;'
);

const productColumns = db.prepare('PRAGMA table_info(products)').all() as Array<{ name: string }>;
const existingProductColNames = new Set(productColumns.map((c) => c.name));
if (!existingProductColNames.has('wishlist_only')) {
  db.exec(`ALTER TABLE products ADD COLUMN wishlist_only INTEGER NOT NULL DEFAULT 0;`);
}

const trackingPhotoColumns = db
  .prepare('PRAGMA table_info(tracking_photos)')
  .all() as Array<{ name: string }>;
const existingTrackingColNames = new Set(trackingPhotoColumns.map((c) => c.name));
if (!existingTrackingColNames.has('company_origin')) {
  db.exec(
    `ALTER TABLE tracking_photos ADD COLUMN company_origin TEXT NOT NULL DEFAULT 'KalaKart Fulfillment HQ, Jaipur';`
  );
}

const productCountRow = db
  .prepare('SELECT COUNT(*) as count FROM products')
  .get() as { count: number };

if (productCountRow.count === 0) {
  const now = new Date().toISOString();
  const insertProduct = db.prepare(`
    INSERT INTO products (
      id, code, title, category, price, original_price, discount_label,
      rating, review_count, artisan, origin, description, materials,
      dimensions, featured, image, svg_key, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const p of PRODUCTS) {
    insertProduct.run(
      p.id,
      p.code,
      p.title,
      p.category,
      p.price,
      p.originalPrice ?? null,
      p.discountLabel ?? null,
      p.rating,
      p.reviewCount,
      p.artisan,
      p.origin,
      p.description,
      p.materials,
      p.dimensions,
      p.featured ? 1 : 0,
      p.image ?? null,
      p.svgKey ?? null,
      now,
      now
    );
  }
}
