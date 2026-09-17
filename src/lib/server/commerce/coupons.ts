import type { DatabaseSync } from "node:sqlite";
import type { CouponOption } from "../../commerce/types.ts";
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
  minimumOrderAmountKrw: number;
  validFrom: string | null;
  validTo: string | null;
};

function toCoupon(record: CouponRecord): Coupon {
  if (record.kind === "fixed" && record.amountKrw !== null) {
    return {
      id: record.id, name: record.name, kind: record.kind, amountKrw: record.amountKrw,
      minimumOrderAmountKrw: record.minimumOrderAmountKrw,
      validFrom: record.validFrom, validTo: record.validTo,
    };
  }
  if (record.kind === "rate" && record.rateBps !== null) {
    return {
      id: record.id, name: record.name, kind: record.kind, rateBps: record.rateBps,
      minimumOrderAmountKrw: record.minimumOrderAmountKrw,
      validFrom: record.validFrom, validTo: record.validTo,
    };
  }
  throw new Error("쿠폰 데이터가 올바르지 않습니다.");
}

function getPeriodReason(coupon: Coupon, now: Date): string | null {
  if (coupon.validFrom !== null && now.getTime() < Date.parse(coupon.validFrom)) {
    return "사용 기간이 시작되지 않은 쿠폰입니다.";
  }
  if (coupon.validTo !== null && now.getTime() >= Date.parse(coupon.validTo)) {
    return "사용 기간이 지난 쿠폰입니다.";
  }
  return null;
}

export function getCouponOption(
  coupon: Coupon,
  subtotalKrw: number,
  hasItems: boolean,
  now = new Date(),
): CouponOption {
  const periodReason = getPeriodReason(coupon, now);
  if (periodReason !== null) {
    return { coupon, applicable: false, unavailableReason: periodReason };
  }
  if (subtotalKrw < coupon.minimumOrderAmountKrw) {
    return {
      coupon,
      applicable: false,
      unavailableReason: "최소 주문금액을 채워 주세요.",
      missingAmountKrw: coupon.minimumOrderAmountKrw - subtotalKrw,
    };
  }
  if (!hasItems) {
    return {
      coupon,
      applicable: false,
      unavailableReason: "상품을 담으면 쿠폰 할인이 적용됩니다.",
    };
  }
  return { coupon, applicable: true };
}

const couponColumns = `
  c.id, c.name, c.kind, c.amount_krw AS amountKrw, c.rate_bps AS rateBps,
  c.minimum_order_amount_krw AS minimumOrderAmountKrw,
  c.valid_from AS validFrom, c.valid_to AS validTo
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
    const coupon = listCouponsForUser(db, userId).find(({ id }) => id === couponId);
    if (!coupon) {
      throw new CommerceError("사용할 수 없는 쿠폰입니다.");
    }
    const periodReason = getPeriodReason(coupon, new Date());
    if (periodReason !== null) {
      throw new CommerceError(periodReason);
    }
    db.prepare(`
      INSERT INTO cart_coupons (user_id, coupon_id) VALUES (?, ?)
      ON CONFLICT (user_id) DO UPDATE SET coupon_id = excluded.coupon_id
    `).run(userId, couponId);
  });
}
