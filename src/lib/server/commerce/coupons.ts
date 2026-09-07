import type { DatabaseSync } from "node:sqlite";
import { CommerceError } from "./errors.ts";
import type { Coupon } from "./models.ts";
import { withImmediateTransaction } from "./transaction.ts";
import { assertUser } from "./validation.ts";

type CouponRecord = {
  id: string;
  name: string;
  kind: "fixed" | "rate";
  amountKrw: number | null;
  rateBps: number | null;
};

function toCoupon(record: CouponRecord): Coupon {
  if (record.kind === "fixed" && record.amountKrw !== null) {
    return { id: record.id, name: record.name, kind: record.kind, amountKrw: record.amountKrw };
  }
  if (record.kind === "rate" && record.rateBps !== null) {
    return { id: record.id, name: record.name, kind: record.kind, rateBps: record.rateBps };
  }
  throw new Error("쿠폰 데이터가 올바르지 않습니다.");
}

const couponColumns = `
  c.id, c.name, c.kind, c.amount_krw AS amountKrw, c.rate_bps AS rateBps
`;

export function listCouponsForUser(db: DatabaseSync, userId: string): Coupon[] {
  assertUser(db, userId);
  const records = db.prepare(`
    SELECT ${couponColumns}
    FROM coupons c
    JOIN user_coupons uc ON uc.coupon_id = c.id
    WHERE uc.user_id = ?
    ORDER BY c.id
  `).all(userId) as CouponRecord[];
  return records.map(toCoupon);
}

export function getSelectedCoupon(db: DatabaseSync, userId: string): Coupon | null {
  assertUser(db, userId);
  const record = db.prepare(`
    SELECT ${couponColumns}
    FROM coupons c
    JOIN cart_coupons cc ON cc.coupon_id = c.id
    JOIN user_coupons uc ON uc.user_id = cc.user_id AND uc.coupon_id = cc.coupon_id
    WHERE cc.user_id = ?
  `).get(userId) as CouponRecord | undefined;
  return record ? toCoupon(record) : null;
}

export function setCartCoupon(
  db: DatabaseSync,
  userId: string,
  couponId: string | null,
): void {
  return withImmediateTransaction(db, () => {
    assertUser(db, userId);
    if (couponId === null) {
      db.prepare("DELETE FROM cart_coupons WHERE user_id = ?").run(userId);
      return;
    }
    if (!listCouponsForUser(db, userId).some(({ id }) => id === couponId)) {
      throw new CommerceError("사용할 수 없는 쿠폰입니다.");
    }
    db.prepare(`
      INSERT INTO cart_coupons (user_id, coupon_id) VALUES (?, ?)
      ON CONFLICT (user_id) DO UPDATE SET coupon_id = excluded.coupon_id
    `).run(userId, couponId);
  });
}
