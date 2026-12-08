import type { DatabaseSync } from "node:sqlite";
import { calculateUnitCost } from "./product-economics.ts";
import { initializeCustomers } from "./customer-migration.ts";
import { schema } from "./schema.ts";
import { seedCoupons, seedProducts, seedUserCoupons } from "./seed-data.ts";
import { initializeEventIds } from "./event-ids.ts";
import { initializeEventLog } from "./event-log.ts";
import { initializeSeedCouponCampaignCosts } from "./marketing-costs.ts";

export function initializeDatabase(db: DatabaseSync): void {
  db.exec("BEGIN IMMEDIATE");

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

    const couponColumnNames = new Set(
      (db.prepare("PRAGMA table_info(coupons)").all() as { name: string }[])
        .map(({ name }) => name),
    );
    const minimumOrderAmountAdded = !couponColumnNames.has("minimum_order_amount_krw");
    if (minimumOrderAmountAdded) {
      db.exec(`ALTER TABLE coupons ADD COLUMN minimum_order_amount_krw INTEGER NOT NULL DEFAULT 0
        CHECK (minimum_order_amount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER})`);
      const t2Coupon = seedCoupons.find(({ id }) => id === "fixed-3000")!;
      db.prepare("UPDATE coupons SET minimum_order_amount_krw = ? WHERE id = ?")
        .run(t2Coupon.minimumOrderAmountKrw, t2Coupon.id);
    }
    if (!couponColumnNames.has("valid_from")) {
      db.exec("ALTER TABLE coupons ADD COLUMN valid_from TEXT");
    }
    if (!couponColumnNames.has("valid_to")) {
      db.exec("ALTER TABLE coupons ADD COLUMN valid_to TEXT");
    }

    const orderCouponColumnNames = new Set(
      (db.prepare("PRAGMA table_info(order_coupon_snapshots)").all() as { name: string }[])
        .map(({ name }) => name),
    );
    if (!orderCouponColumnNames.has("minimum_order_amount_krw")) {
      db.exec(`ALTER TABLE order_coupon_snapshots ADD COLUMN minimum_order_amount_krw INTEGER
        CHECK (minimum_order_amount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER})`);
    }
    if (!orderCouponColumnNames.has("valid_from")) {
      db.exec("ALTER TABLE order_coupon_snapshots ADD COLUMN valid_from TEXT");
    }
    if (!orderCouponColumnNames.has("valid_to")) {
      db.exec("ALTER TABLE order_coupon_snapshots ADD COLUMN valid_to TEXT");
    }
    if (!orderCouponColumnNames.has("qualification_basis")) {
      db.exec(`ALTER TABLE order_coupon_snapshots ADD COLUMN qualification_basis TEXT
        CHECK (qualification_basis IS NULL OR qualification_basis = 'subtotal_before_discount')`);
    }

    const productColumnNames = new Set(
      (db.prepare("PRAGMA table_info(products)").all() as { name: string }[])
        .map(({ name }) => name),
    );
    const activeStatusAdded = !productColumnNames.has("active_status");
    if (activeStatusAdded) {
      db.exec(`ALTER TABLE products ADD COLUMN active_status INTEGER NOT NULL DEFAULT 0
        CHECK (active_status IN (0, 1))`);
    }
    if (!productColumnNames.has("category")) {
      db.exec(`ALTER TABLE products ADD COLUMN category TEXT
        CHECK (
          (category IS NULL AND active_status = 0)
          OR (category IS NOT NULL AND category IN ('fresh_food', 'meal_solution', 'dairy', 'beverage', 'household'))
        )`);
    }
    if (!productColumnNames.has("unit_cost_krw")) {
      db.exec(`ALTER TABLE products ADD COLUMN unit_cost_krw INTEGER
        CHECK (
          (unit_cost_krw IS NULL AND active_status = 0)
          OR (unit_cost_krw IS NOT NULL AND unit_cost_krw BETWEEN 0 AND price_krw)
        )`);
    }

    initializeCustomers(db);

    db.prepare("UPDATE products SET image_url = ? WHERE image_url LIKE ?")
      .run("/images/product-placeholder.svg", "https://cdn.dummyjson.com/product-images/%");

    // 상품마다 그림이 생겼다(2026-12-08). 예전에 넣어 둔 공용 예시 그림만 그 상품의 그림으로 바꾼다 —
    // 직접 지정한 이미지 주소는 건드리지 않는다.
    const useOwnImage = db.prepare("UPDATE products SET image_url = ? WHERE id = ? AND image_url = ?");
    for (const product of seedProducts) {
      useOwnImage.run(product.imageUrl, product.id, "/images/product-placeholder.svg");
    }

    const insertProduct = db.prepare(`
      INSERT INTO products (
        id, name, price_krw, image_url, source_id, source_url,
        category, unit_cost_krw, active_status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING
    `);
    const backfillProduct = db.prepare(`
      UPDATE products
      SET category = COALESCE(category, ?),
          unit_cost_krw = COALESCE(unit_cost_krw, ?),
          active_status = CASE
            WHEN ? = 1 THEN ?
            ELSE active_status
          END
      WHERE id = ? AND (? = 1 OR category IS NULL OR unit_cost_krw IS NULL)
    `);
    for (const product of seedProducts) {
      const unitCostKrw = calculateUnitCost(product.priceKrw, product.category);
      insertProduct.run(
        product.id,
        product.name,
        product.priceKrw,
        product.imageUrl,
        product.sourceId,
        product.sourceUrl,
        product.category,
        unitCostKrw,
        product.activeStatus ? 1 : 0,
      );
      const storedPrice = db.prepare("SELECT price_krw AS priceKrw FROM products WHERE id = ?")
        .get(product.id) as { priceKrw: number };
      backfillProduct.run(
        product.category,
        calculateUnitCost(storedPrice.priceKrw, product.category),
        activeStatusAdded ? 1 : 0,
        product.activeStatus ? 1 : 0,
        product.id,
        activeStatusAdded ? 1 : 0,
      );
    }

    const insertCoupon = db.prepare(`
      INSERT INTO coupons (
        id, name, kind, amount_krw, rate_bps,
        minimum_order_amount_krw, valid_from, valid_to
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING
    `);
    const seededAt = new Date();
    for (const coupon of seedCoupons) {
      const validityDays = "validityDays" in coupon ? coupon.validityDays : null;
      insertCoupon.run(
        coupon.id,
        coupon.name,
        coupon.kind,
        coupon.kind === "fixed" ? coupon.amountKrw : null,
        coupon.kind === "rate" ? coupon.rateBps : null,
        coupon.minimumOrderAmountKrw,
        validityDays === null ? null : seededAt.toISOString(),
        validityDays === null ? null : new Date(seededAt.getTime() + validityDays * 86400000).toISOString(),
      );
    }

    initializeSeedCouponCampaignCosts(db, seedCoupons, seededAt);

    const insertUserCoupon = db.prepare(`
      INSERT INTO user_coupons (user_id, coupon_id) VALUES (?, ?)
      ON CONFLICT (user_id, coupon_id) DO NOTHING
    `);
    for (const userCoupon of seedUserCoupons) {
      insertUserCoupon.run(userCoupon.userId, userCoupon.couponId);
    }

    initializeEventIds(db);
    initializeEventLog(db);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
