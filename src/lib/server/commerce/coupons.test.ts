// @vitest-environment node

import { describe, expect, it } from "vitest";
import type { Coupon } from "./models";
import { getCouponOption } from "./coupons";

const t2: Coupon = {
  id: "fixed-3000",
  name: "3,000원 할인 쿠폰",
  kind: "fixed",
  amountKrw: 3000,
  minimumOrderAmountKrw: 30000,
  validFrom: null,
  validTo: null,
};

const t3: Coupon = {
  id: "fixed-7000",
  name: "7,000원 할인 쿠폰",
  kind: "fixed",
  amountKrw: 7000,
  minimumOrderAmountKrw: 50000,
  validFrom: "2026-09-14T00:00:00.000Z",
  validTo: "2026-09-28T00:00:00.000Z",
};

describe("쿠폰 적용 조건", () => {
  it("할인 전 상품 합계가 최소 주문금액에 도달하는 순간 적용한다", () => {
    const now = new Date("2026-09-20T00:00:00.000Z");
    expect(getCouponOption(t2, 29999, true, now)).toMatchObject({
      applicable: false,
      unavailableReason: "최소 주문금액을 채워 주세요.",
      missingAmountKrw: 1,
    });
    expect(getCouponOption(t2, 30000, true, now)).toMatchObject({ applicable: true });
  });

  it("시작 시각은 포함하고 종료 시각부터 사용할 수 없으며 사유를 구분한다", () => {
    expect(getCouponOption(t3, 50000, true, new Date("2026-09-13T23:59:59.999Z")))
      .toMatchObject({ applicable: false, unavailableReason: "사용 기간이 시작되지 않은 쿠폰입니다." });
    expect(getCouponOption(t3, 50000, true, new Date(t3.validFrom!)))
      .toMatchObject({ applicable: true });
    expect(getCouponOption(t3, 50000, true, new Date("2026-09-27T23:59:59.999Z")))
      .toMatchObject({ applicable: true });
    expect(getCouponOption(t3, 50000, true, new Date(t3.validTo!)))
      .toMatchObject({ applicable: false, unavailableReason: "사용 기간이 지난 쿠폰입니다." });
  });
});
