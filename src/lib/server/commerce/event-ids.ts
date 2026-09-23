import type { DatabaseSync } from "node:sqlite";

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function kstDay(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10).replaceAll("-", "");
}

function formatSequence(prefix: string, sequence: number, digits: number): string {
  if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence >= 10 ** digits) {
    throw new Error(`이벤트 ${prefix} ID 발급 범위를 초과했습니다.`);
  }
  return `${prefix}${String(sequence).padStart(digits, "0")}`;
}

function rebuildMappingWithoutForeignKey(
  db: DatabaseSync,
  table: "event_product_ids" | "event_coupon_ids",
  columns: string,
  createTable: string,
): void {
  const references = db.prepare(`PRAGMA foreign_key_list(${table})`).all();
  if (references.length === 0) return;
  const previous = `${table}_with_foreign_key`;
  db.exec(`ALTER TABLE ${table} RENAME TO ${previous}`);
  db.exec(createTable);
  db.exec(`INSERT INTO ${table} (${columns}) SELECT ${columns} FROM ${previous}`);
  db.exec(`DROP TABLE ${previous}`);
}

export function initializeEventIds(db: DatabaseSync, now = new Date()): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS event_product_ids (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id TEXT NOT NULL UNIQUE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS event_coupon_ids (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      coupon_id TEXT NOT NULL UNIQUE,
      campaign_day TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS event_campaign_ids (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id TEXT NOT NULL UNIQUE,
      campaign_day TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS event_order_ids (
      sequence INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT UNIQUE REFERENCES orders(id),
      order_day TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS event_checkout_intents (
      customer_id TEXT PRIMARY KEY,
      event_order_sequence INTEGER NOT NULL UNIQUE REFERENCES event_order_ids(sequence),
      issued_at_ms INTEGER NOT NULL
    ) STRICT;
  `);
  rebuildMappingWithoutForeignKey(
    db,
    "event_product_ids",
    "sequence, product_id",
    "CREATE TABLE event_product_ids (sequence INTEGER PRIMARY KEY AUTOINCREMENT, product_id TEXT NOT NULL UNIQUE) STRICT",
  );
  rebuildMappingWithoutForeignKey(
    db,
    "event_coupon_ids",
    "sequence, coupon_id, campaign_day",
    "CREATE TABLE event_coupon_ids (sequence INTEGER PRIMARY KEY AUTOINCREMENT, coupon_id TEXT NOT NULL UNIQUE, campaign_day TEXT NOT NULL) STRICT",
  );

  const insertProduct = db.prepare("INSERT INTO event_product_ids (product_id) VALUES (?) ON CONFLICT (product_id) DO NOTHING");
  const products = db.prepare("SELECT id FROM products ORDER BY source_id, id").all() as { id: string }[];
  for (const { id } of products) insertProduct.run(id);

  const insertCoupon = db.prepare("INSERT INTO event_coupon_ids (coupon_id, campaign_day) VALUES (?, ?) ON CONFLICT (coupon_id) DO NOTHING");
  const coupons = db.prepare("SELECT id FROM coupons ORDER BY id").all() as { id: string }[];
  const day = kstDay(now);
  for (const { id } of coupons) insertCoupon.run(id, day);

  const campaignCount = db.prepare("SELECT COUNT(*) AS count FROM event_campaign_ids")
    .get() as { count: number };
  if (campaignCount.count === 0) {
    db.exec(`
      INSERT INTO event_campaign_ids (sequence, source_id, campaign_day)
      SELECT sequence, 'coupon:' || coupon_id, campaign_day
      FROM event_coupon_ids
      ORDER BY sequence
    `);
  } else {
    db.exec(`
      INSERT INTO event_campaign_ids (source_id, campaign_day)
      SELECT 'coupon:' || coupon_id, campaign_day
      FROM event_coupon_ids
      WHERE NOT EXISTS (
        SELECT 1 FROM event_campaign_ids
        WHERE source_id = 'coupon:' || event_coupon_ids.coupon_id
      )
      ORDER BY sequence
    `);
  }
}

export function getEventProductId(db: DatabaseSync, productId: string): string {
  db.prepare("INSERT INTO event_product_ids (product_id) VALUES (?) ON CONFLICT (product_id) DO NOTHING").run(productId);
  const row = db.prepare("SELECT sequence FROM event_product_ids WHERE product_id = ?").get(productId) as { sequence: number };
  return formatSequence("P", row.sequence, 4);
}

export function getEventCouponIds(db: DatabaseSync, couponId: string, now = new Date()): {
  couponId: string;
  campaignId: string;
} {
  db.prepare("INSERT INTO event_coupon_ids (coupon_id, campaign_day) VALUES (?, ?) ON CONFLICT (coupon_id) DO NOTHING")
    .run(couponId, kstDay(now));
  const row = db.prepare("SELECT sequence, campaign_day AS campaignDay FROM event_coupon_ids WHERE coupon_id = ?")
    .get(couponId) as { sequence: number; campaignDay: string };
  return {
    couponId: formatSequence("CPN-", row.sequence, 6),
    campaignId: storedCampaignId(db, `coupon:${couponId}`, row.campaignDay),
  };
}

function storedCampaignId(
  db: DatabaseSync,
  sourceId: string,
  campaignDay: string,
): string {
  db.prepare(`
    INSERT INTO event_campaign_ids (source_id, campaign_day)
    VALUES (?, ?)
    ON CONFLICT (source_id) DO NOTHING
  `).run(sourceId, campaignDay);
  const row = db.prepare(`
    SELECT sequence, campaign_day AS campaignDay
    FROM event_campaign_ids
    WHERE source_id = ?
  `).get(sourceId) as { sequence: number; campaignDay: string };
  return `CMP-${row.campaignDay}-${formatSequence("", row.sequence, 3)}`;
}

export function getEventCampaignId(
  db: DatabaseSync,
  sourceId: string,
  now = new Date(),
): string {
  return storedCampaignId(db, sourceId, kstDay(now));
}

function getEventOrderId(sequence: number, day: string): string {
  return `O${day}-${formatSequence("", sequence, 6)}`;
}

export function reserveCheckoutOrderId(db: DatabaseSync, customerId: string, now = new Date()): string {
  const existing = db.prepare(`
    SELECT oi.sequence, oi.order_day AS orderDay, ci.issued_at_ms AS issuedAtMs
    FROM event_checkout_intents ci
    JOIN event_order_ids oi ON oi.sequence = ci.event_order_sequence
    WHERE ci.customer_id = ?
  `).get(customerId) as { sequence: number; orderDay: string; issuedAtMs: number } | undefined;
  if (existing && now.getTime() - existing.issuedAtMs < 30 * 60 * 1000) {
    return getEventOrderId(existing.sequence, existing.orderDay);
  }
  db.prepare("DELETE FROM event_checkout_intents WHERE customer_id = ?").run(customerId);
  const day = kstDay(now);
  const row = db.prepare("INSERT INTO event_order_ids (order_day) VALUES (?) RETURNING sequence").get(day) as { sequence: number };
  db.prepare("INSERT INTO event_checkout_intents (customer_id, event_order_sequence, issued_at_ms) VALUES (?, ?, ?)")
    .run(customerId, row.sequence, now.getTime());
  return getEventOrderId(row.sequence, day);
}

export function bindPurchaseOrderId(
  db: DatabaseSync,
  customerId: string,
  internalOrderId: string,
  now = new Date(),
): string {
  const mapped = db.prepare("SELECT sequence, order_day AS orderDay FROM event_order_ids WHERE order_id = ?")
    .get(internalOrderId) as { sequence: number; orderDay: string } | undefined;
  if (mapped) return getEventOrderId(mapped.sequence, mapped.orderDay);

  const intent = db.prepare(`
    SELECT oi.sequence, oi.order_day AS orderDay
    FROM event_checkout_intents ci
    JOIN event_order_ids oi ON oi.sequence = ci.event_order_sequence
    WHERE ci.customer_id = ?
  `).get(customerId) as { sequence: number; orderDay: string } | undefined;
  if (intent) {
    db.prepare("UPDATE event_order_ids SET order_id = ? WHERE sequence = ?").run(internalOrderId, intent.sequence);
    db.prepare("DELETE FROM event_checkout_intents WHERE customer_id = ?").run(customerId);
    return getEventOrderId(intent.sequence, intent.orderDay);
  }
  const day = kstDay(now);
  const row = db.prepare("INSERT INTO event_order_ids (order_id, order_day) VALUES (?, ?) RETURNING sequence")
    .get(internalOrderId, day) as { sequence: number };
  return getEventOrderId(row.sequence, day);
}
