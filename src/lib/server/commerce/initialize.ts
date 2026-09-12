import type { DatabaseSync } from "node:sqlite";
import { schema } from "./schema.ts";
import { seedCoupons, seedProducts, seedUserCoupons, seedUsers } from "./seed-data.ts";

export function initializeDatabase(db: DatabaseSync): void {
  db.exec("BEGIN");

  try {
    db.exec(schema);

    const orderColumnNames = new Set(
      (db.prepare("PRAGMA table_info(orders)").all() as { name: string }[])
        .map(({ name }) => name),
    );
    if (!orderColumnNames.has("subtotal_krw")) {
      db.exec(`ALTER TABLE orders ADD COLUMN subtotal_krw INTEGER
        CHECK (subtotal_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER})`);
    }
    if (!orderColumnNames.has("discount_krw")) {
      db.exec(`ALTER TABLE orders ADD COLUMN discount_krw INTEGER
        CHECK (discount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER})`);
    }
    if (!orderColumnNames.has("shipping_krw")) {
      db.exec(`ALTER TABLE orders ADD COLUMN shipping_krw INTEGER
        CHECK (shipping_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER})`);
    }

    const insertUser = db.prepare(`
      INSERT INTO users (id, name) VALUES (?, ?)
      ON CONFLICT (id) DO NOTHING
    `);
    for (const user of seedUsers) {
      insertUser.run(user.id, user.name);
    }

    const insertProduct = db.prepare(`
      INSERT INTO products (id, name, price_krw, image_url, source_id, source_url)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING
    `);
    for (const product of seedProducts) {
      insertProduct.run(
        product.id,
        product.name,
        product.priceKrw,
        product.imageUrl,
        product.sourceId,
        product.sourceUrl,
      );
    }

    const insertCoupon = db.prepare(`
      INSERT INTO coupons (id, name, kind, amount_krw, rate_bps)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING
    `);
    for (const coupon of seedCoupons) {
      insertCoupon.run(
        coupon.id,
        coupon.name,
        coupon.kind,
        coupon.kind === "fixed" ? coupon.amountKrw : null,
        coupon.kind === "rate" ? coupon.rateBps : null,
      );
    }

    const insertUserCoupon = db.prepare(`
      INSERT INTO user_coupons (user_id, coupon_id) VALUES (?, ?)
      ON CONFLICT (user_id, coupon_id) DO NOTHING
    `);
    for (const userCoupon of seedUserCoupons) {
      insertUserCoupon.run(userCoupon.userId, userCoupon.couponId);
    }

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
