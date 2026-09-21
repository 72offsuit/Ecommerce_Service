// @vitest-environment node

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCart, saveCartItem } from "./cart";
import { getSelectedCoupon, listCouponsForUser, setCartCoupon } from "./coupons";
import { openDatabase } from "./database";
import { CommerceError } from "./errors";
import { initializeDatabase } from "./initialize";
import { getOrder, getOrderCostItems, listOrders } from "./orders";
import { addToCart, checkout, getCartSummary, removeFromCart, updateCartQuantity } from "./purchase";
import { assertUser } from "./validation";

const userA = "test-user-1";
const userB = "test-user-2";
const userC = "test-user-3";
const appleId = "dummyjson-16";
const chickenId = "dummyjson-19";

describe("서버 구매 규칙", () => {
  let directory: string;
  let databasePath: string;
  let db: DatabaseSync;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "commerce-purchase-"));
    databasePath = join(directory, "commerce.sqlite");
    db = openDatabase(databasePath);
    initializeDatabase(db);
  });

  afterEach(() => {
    db.close();
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it("서버 상품 단가와 배송 정책으로 주문 예상 금액을 계산한다", () => {
    addToCart(db, userA, appleId, 2);
    const cart = addToCart(db, userA, chickenId, 1);

    expect(cart).toEqual({
      items: [
        { productId: appleId, name: "사과", unitPriceKrw: 3900, quantity: 2, lineTotalKrw: 7800, activeStatus: true },
        { productId: chickenId, name: "닭고기", unitPriceKrw: 7900, quantity: 1, lineTotalKrw: 7900, activeStatus: true },
      ],
      subtotalKrw: 15700,
      discountKrw: 0,
      shippingKrw: 3000,
      shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 40000, qualificationBasis: "subtotal_before_discount" },
      freeShippingRemainingKrw: 24300,
      totalKrw: 18700,
      selectedCoupon: null,
    });
  });

  it("빈 장바구니에는 배송비를 부과하지 않고 할인 전 40,000원 경계로 무료배송을 판정한다", () => {
    expect(getCartSummary(db, userB)).toMatchObject({
      shippingKrw: 0, freeShippingRemainingKrw: 40000, totalKrw: 0,
    });
    db.prepare("UPDATE products SET price_krw = 39999 WHERE id = ?").run(appleId);
    setCartCoupon(db, userB, "fixed-3000");
    expect(addToCart(db, userB, appleId, 1)).toMatchObject({
      subtotalKrw: 39999,
      discountKrw: 3000,
      shippingKrw: 3000,
      freeShippingRemainingKrw: 1,
      totalKrw: 39999,
    });

    db.prepare("UPDATE products SET price_krw = 40000 WHERE id = ?").run(appleId);
    expect(getCartSummary(db, userB)).toMatchObject({
      subtotalKrw: 40000,
      discountKrw: 3000,
      shippingKrw: 0,
      freeShippingRemainingKrw: 0,
      totalKrw: 37000,
    });
    expect(checkout(db, userB)).toMatchObject({
      subtotalKrw: 40000,
      discountKrw: 3000,
      shippingKrw: 0,
      totalKrw: 37000,
    });
  });

  it("설정값으로 배송비를 계산하고 주문 뒤 정책이 바뀌어도 당시 금액과 정책을 보존한다", () => {
    vi.stubEnv("ECOMMERCE_SHIPPING_FEE_KRW", "2500");
    vi.stubEnv("ECOMMERCE_FREE_SHIPPING_THRESHOLD_KRW", "5000");
    expect(addToCart(db, userA, appleId, 1)).toMatchObject({
      shippingKrw: 2500, freeShippingRemainingKrw: 1100, totalKrw: 6400,
    });
    const order = checkout(db, userA);
    expect(order).toMatchObject({
      shippingKrw: 2500,
      totalKrw: 6400,
      shippingPolicy: { feeKrw: 2500, freeShippingThresholdKrw: 5000, qualificationBasis: "subtotal_before_discount" },
    });

    vi.stubEnv("ECOMMERCE_SHIPPING_FEE_KRW", "4000");
    vi.stubEnv("ECOMMERCE_FREE_SHIPPING_THRESHOLD_KRW", "10000");
    expect(getOrder(db, userA, order.id)).toEqual(order);
    expect(addToCart(db, userA, appleId, 1)).toMatchObject({
      shippingKrw: 4000, freeShippingRemainingKrw: 6100, totalKrw: 7900,
    });
  });

  it("잘못된 배송 설정값은 주문 금액으로 사용하지 않는다", () => {
    vi.stubEnv("ECOMMERCE_SHIPPING_FEE_KRW", "-1");
    expect(() => getCartSummary(db, userA)).toThrow("ECOMMERCE_SHIPPING_FEE_KRW은 0 이상의 정수여야 합니다.");
  });

  it("사용자별 보유 쿠폰을 구분하고 미보유 쿠폰 선택을 거부한다", () => {
    expect(listCouponsForUser(db, userA)).toEqual([]);
    expect(listCouponsForUser(db, userB).map(({ id }) => id)).toEqual(["fixed-3000", "rate-10"]);
    expect(() => setCartCoupon(db, userA, "fixed-3000")).toThrow("사용할 수 없는 쿠폰입니다.");
    expect(getSelectedCoupon(db, userA)).toBeNull();
  });

  it("조건 없는 정액 쿠폰은 상품 금액까지만 할인하고 선택과 해제를 사용자별로 저장한다", () => {
    db.prepare("UPDATE coupons SET minimum_order_amount_krw = 0 WHERE id = 'fixed-3000'").run();
    setCartCoupon(db, userB, "fixed-3000");
    expect(getCartSummary(db, userB)).toMatchObject({
      subtotalKrw: 0,
      discountKrw: 0,
      totalKrw: 0,
      selectedCoupon: {
        coupon: { id: "fixed-3000", kind: "fixed", amountKrw: 3000 },
        applicable: false,
        unavailableReason: "상품을 담으면 쿠폰 할인이 적용됩니다.",
      },
    });

    expect(addToCart(db, userB, "dummyjson-21", 1)).toMatchObject({
      subtotalKrw: 1500,
      discountKrw: 1500,
      totalKrw: 3000,
      selectedCoupon: { applicable: true },
    });
    expect(getSelectedCoupon(db, userA)).toBeNull();
    setCartCoupon(db, userB, null);
    expect(getCartSummary(db, userB)).toMatchObject({ selectedCoupon: null, totalKrw: 4500 });
  });

  it("T2 최소금액 경계에서 할인 적용을 바꾸고 미달 주문에는 쿠폰을 기록하지 않는다", () => {
    db.prepare("UPDATE products SET price_krw = 29999 WHERE id = ?").run(appleId);
    addToCart(db, userB, appleId, 1);
    setCartCoupon(db, userB, "fixed-3000");
    expect(getCartSummary(db, userB)).toMatchObject({
      subtotalKrw: 29999, discountKrw: 0,
      selectedCoupon: { applicable: false, missingAmountKrw: 1 },
    });

    db.prepare("UPDATE products SET price_krw = 30000 WHERE id = ?").run(appleId);
    expect(getCartSummary(db, userB)).toMatchObject({
      subtotalKrw: 30000, discountKrw: 3000, totalKrw: 30000,
      selectedCoupon: { applicable: true },
    });

    db.prepare("UPDATE products SET price_krw = 29999 WHERE id = ?").run(appleId);
    expect(checkout(db, userB)).toMatchObject({
      subtotalKrw: 29999, discountKrw: 0, shippingKrw: 3000,
      totalKrw: 32999, coupon: null,
    });
  });

  it("무료배송은 쿠폰 할인 전 상품 합계로 판정하고 할인 뒤 다시 부과하지 않는다", () => {
    db.prepare("UPDATE products SET price_krw = 40000 WHERE id = ?").run(appleId);
    addToCart(db, userB, appleId, 1);
    setCartCoupon(db, userB, "fixed-3000");
    expect(getCartSummary(db, userB)).toMatchObject({
      subtotalKrw: 40000, discountKrw: 3000, shippingKrw: 0, totalKrw: 37000,
    });
    expect(checkout(db, userB)).toMatchObject({
      subtotalKrw: 40000, discountKrw: 3000, shippingKrw: 0, totalKrw: 37000,
      coupon: { minimumOrderAmountKrw: 30000, qualificationBasis: "subtotal_before_discount" },
    });
  });

  it("T3 유효기간이 지나면 선택을 거부하고 기존 선택도 할인하지 않는다", () => {
    addToCart(db, userC, appleId, 13);
    setCartCoupon(db, userC, "fixed-7000");
    expect(getCartSummary(db, userC)).toMatchObject({
      subtotalKrw: 50700, discountKrw: 7000, shippingKrw: 0, totalKrw: 43700,
    });

    db.prepare("UPDATE coupons SET valid_from = ?, valid_to = ? WHERE id = 'fixed-7000'")
      .run(
        new Date(Date.now() - 2 * 86400000).toISOString(),
        new Date(Date.now() - 86400000).toISOString(),
      );
    expect(() => setCartCoupon(db, userC, "fixed-7000"))
      .toThrow("사용 기간이 지난 쿠폰입니다.");
    expect(getCartSummary(db, userC)).toMatchObject({
      discountKrw: 0,
      selectedCoupon: { applicable: false, unavailableReason: "사용 기간이 지난 쿠폰입니다." },
    });
    expect(checkout(db, userC)).toMatchObject({
      subtotalKrw: 50700, discountKrw: 0, totalKrw: 50700, coupon: null,
    });
  });

  it("T3 주문은 적용 당시 14일 기간과 최소금액을 스냅샷에 보존한다", () => {
    addToCart(db, userC, appleId, 13);
    const coupon = listCouponsForUser(db, userC).find(({ id }) => id === "fixed-7000")!;
    setCartCoupon(db, userC, coupon.id);
    const order = checkout(db, userC);
    expect(order).toMatchObject({
      discountKrw: 7000,
      coupon: {
        id: coupon.id,
        minimumOrderAmountKrw: 50000,
        validFrom: coupon.validFrom,
        validTo: coupon.validTo,
        qualificationBasis: "subtotal_before_discount",
      },
    });
    db.prepare("UPDATE coupons SET minimum_order_amount_krw = 0, valid_from = NULL, valid_to = NULL WHERE id = ?")
      .run(coupon.id);
    expect(getOrder(db, userC, order.id)?.coupon).toEqual(order.coupon);
  });

  it("정률 쿠폰은 basis point로 계산하고 1원 미만을 버리며 장바구니 변경 후 다시 계산한다", () => {
    setCartCoupon(db, userB, "rate-10");
    expect(addToCart(db, userB, "dummyjson-21", 1)).toMatchObject({
      subtotalKrw: 1500, discountKrw: 150, totalKrw: 4350,
    });
    expect(updateCartQuantity(db, userB, "dummyjson-21", 3)).toMatchObject({
      subtotalKrw: 4500, discountKrw: 450, totalKrw: 7050,
    });
    db.prepare("UPDATE products SET price_krw = 9, unit_cost_krw = 7 WHERE id = ?").run(appleId);
    addToCart(db, userB, appleId, 1);
    removeFromCart(db, userB, "dummyjson-21");
    expect(getCartSummary(db, userB)).toMatchObject({ subtotalKrw: 9, discountKrw: 0, totalKrw: 3009 });
  });

  it("반복 담기는 합산하고 사용자별 수정과 삭제를 격리한다", () => {
    addToCart(db, userA, appleId, 1);
    addToCart(db, userB, appleId, 5);
    expect(addToCart(db, userA, appleId, 2).items[0].quantity).toBe(3);
    expect(updateCartQuantity(db, userA, appleId, 99).items[0].quantity).toBe(99);
    expect(updateCartQuantity(db, userA, appleId, 1).items[0].quantity).toBe(1);
    expect(removeFromCart(db, userA, appleId).items).toEqual([]);
    expect(removeFromCart(db, userA, appleId).totalKrw).toBe(0);
    expect(getCartSummary(db, userB).items[0].quantity).toBe(5);
  });

  it("합산 수량이 99개를 초과하면 기존 수량을 유지한다", () => {
    addToCart(db, userA, appleId, 98);
    expect(addToCart(db, userA, appleId, 1).items[0].quantity).toBe(99);
    expect(() => addToCart(db, userA, appleId, 1)).toThrow(CommerceError);
    expect(getCart(db, userA)[0].quantity).toBe(99);
    expect(updateCartQuantity(db, userA, appleId, 1).items[0].quantity).toBe(1);
  });

  it.each([0, -1, 100, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "수량 %s를 담기와 변경에서 거부하고 기존 수량을 유지한다",
    (quantity) => {
      addToCart(db, userA, appleId, 3);
      expect(() => addToCart(db, userA, appleId, quantity)).toThrow(CommerceError);
      expect(() => updateCartQuantity(db, userA, appleId, quantity)).toThrow(CommerceError);
      expect(getCart(db, userA)[0].quantity).toBe(3);
    },
  );

  it("없는 사용자와 상품 및 담기지 않은 항목의 수량 변경을 거부한다", () => {
    expect(assertUser(db, userA)).toMatchObject({ id: userA, name: "고객 A" });
    expect(() => getCartSummary(db, "missing-user")).toThrow(CommerceError);
    expect(() => checkout(db, "missing-user")).toThrow(CommerceError);
    for (const mutate of [addToCart, updateCartQuantity]) {
      expect(() => mutate(db, "missing-user", appleId, 1)).toThrow(CommerceError);
      expect(() => mutate(db, userA, "missing-product", 1)).toThrow(CommerceError);
    }
    expect(() => removeFromCart(db, "missing-user", appleId)).toThrow(CommerceError);
    expect(() => removeFromCart(db, userA, "missing-product")).toThrow(CommerceError);
    expect(() => updateCartQuantity(db, userA, appleId, 1)).toThrow(CommerceError);
    expect(getCart(db, userA)).toEqual([]);
  });

  it("빈 장바구니 주문을 거부하고 주문을 남기지 않는다", () => {
    expect(() => checkout(db, userA)).toThrow("장바구니에 상품을 담아 주세요.");
    expect(listOrders(db, userA)).toEqual([]);
  });

  it("판매중단 상품은 기존 장바구니에서 보존하되 수량 변경과 주문을 막고 삭제만 허용한다", () => {
    saveCartItem(db, userA, appleId, 2);
    db.prepare("UPDATE products SET active_status = 0 WHERE id = ?").run(appleId);

    expect(getCartSummary(db, userA)).toMatchObject({
      items: [{ productId: appleId, name: "사과", quantity: 2, activeStatus: false }],
      subtotalKrw: 7800,
    });
    expect(() => addToCart(db, userA, appleId, 1)).toThrow("판매가 종료된 상품입니다.");
    expect(() => updateCartQuantity(db, userA, appleId, 3)).toThrow("판매가 종료된 상품입니다.");
    expect(() => checkout(db, userA)).toThrow("판매가 종료된 상품을 삭제한 뒤 주문해 주세요.");
    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 2 }]);
    expect(removeFromCart(db, userA, appleId).items).toEqual([]);
  });

  it("주문 시점의 이름과 단가 및 원가를 저장하고 해당 사용자 장바구니만 비운다", () => {
    addToCart(db, userA, appleId, 2);
    addToCart(db, userB, chickenId, 1);
    db.prepare("UPDATE products SET name = ?, price_krw = ?, unit_cost_krw = ? WHERE id = ?")
      .run("새 사과", 4500, 2500, appleId);
    const order = checkout(db, userA);

    expect(order).toMatchObject({
      userId: userA,
      totalKrw: 12000,
      items: [{ productId: appleId, name: "새 사과", unitPriceKrw: 4500, quantity: 2 }],
    });
    expect(order.items[0]).not.toHaveProperty("unitCostKrw");
    expect(getOrderCostItems(db, order.id)).toEqual([
      { productId: appleId, name: "새 사과", unitPriceKrw: 4500, unitCostKrw: 2500, quantity: 2 },
    ]);
    expect(order.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(new Date(order.createdAt).toISOString()).toBe(order.createdAt);
    expect(getCart(db, userA)).toEqual([]);
    expect(getCart(db, userB)[0].quantity).toBe(1);
    expect(listOrders(db, userB)).toEqual([]);
    expect(getOrder(db, userB, order.id)).toBeNull();

    db.prepare("UPDATE products SET name = ?, price_krw = ?, unit_cost_krw = ? WHERE id = ?")
      .run("또 바뀐 사과", 5000, 3500, appleId);
    db.close();
    db = openDatabase(databasePath);
    expect(getOrder(db, userA, order.id)).toEqual(order);
    expect(getOrderCostItems(db, order.id)[0].unitCostKrw).toBe(2500);
    expect(getCart(db, userA)).toEqual([]);
    expect(getCart(db, userB)[0].quantity).toBe(1);
  });

  it("할인된 주문 스냅샷을 저장하고 선택만 정리한 뒤 같은 쿠폰을 다시 사용한다", () => {
    addToCart(db, userB, appleId, 8);
    setCartCoupon(db, userB, "fixed-3000");
    const first = checkout(db, userB);

    expect(first).toMatchObject({
      subtotalKrw: 31200,
      discountKrw: 3000,
      shippingKrw: 3000,
      totalKrw: 31200,
      coupon: {
        id: "fixed-3000", kind: "fixed", amountKrw: 3000,
        minimumOrderAmountKrw: 30000,
        qualificationBasis: "subtotal_before_discount",
      },
    });
    expect(getCart(db, userB)).toEqual([]);
    expect(getSelectedCoupon(db, userB)).toBeNull();
    expect(listCouponsForUser(db, userB)).toHaveLength(2);

    addToCart(db, userB, appleId, 8);
    setCartCoupon(db, userB, "fixed-3000");
    expect(checkout(db, userB)).toMatchObject({ discountKrw: 3000, totalKrw: 31200 });
    expect(listOrders(db, userB)).toHaveLength(2);
  });

  it("실제 할인액이 0원이면 쿠폰 주문 스냅샷을 저장하지 않는다", () => {
    db.prepare("UPDATE products SET price_krw = 0, unit_cost_krw = 0 WHERE id = ?").run(appleId);
    addToCart(db, userB, appleId, 1);
    setCartCoupon(db, userB, "rate-10");

    expect(checkout(db, userB)).toMatchObject({
      subtotalKrw: 0, discountKrw: 0, shippingKrw: 3000, totalKrw: 3000, coupon: null,
    });
    expect(db.prepare("SELECT COUNT(*) AS count FROM order_coupon_snapshots").get()?.count).toBe(0);
  });

  it("쿠폰 선택 정리 실패 시 주문과 장바구니를 롤백하고 선택을 보존한다", () => {
    addToCart(db, userB, appleId, 2);
    setCartCoupon(db, userB, "rate-10");
    db.exec(`CREATE TEMP TRIGGER fail_coupon_clear BEFORE DELETE ON cart_coupons
      BEGIN SELECT RAISE(ABORT, 'coupon clear test failure'); END`);

    expect(() => checkout(db, userB)).toThrow("coupon clear test failure");
    expect(listOrders(db, userB)).toEqual([]);
    expect(getCart(db, userB)).toEqual([{ userId: userB, productId: appleId, quantity: 2 }]);
    expect(getSelectedCoupon(db, userB)?.id).toBe("rate-10");

    db.exec("DROP TRIGGER fail_coupon_clear");
    expect(checkout(db, userB)).toMatchObject({ discountKrw: 780, totalKrw: 10020 });
  });

  it("0원 상품에도 배송 정책을 적용해 구매한다", () => {
    db.prepare("UPDATE products SET price_krw = 0, unit_cost_krw = 0 WHERE id = ?").run(appleId);
    expect(addToCart(db, userA, appleId, 1).totalKrw).toBe(3000);
    expect(checkout(db, userA).totalKrw).toBe(3000);
    expect(getCart(db, userA)).toEqual([]);
  });

  it("단가와 수량의 곱이 안전한 정수 범위를 넘으면 수량 변경과 주문을 거부한다", () => {
    db.prepare("UPDATE products SET price_krw = ? WHERE id = ?")
      .run(Number.MAX_SAFE_INTEGER, appleId);
    addToCart(db, userA, appleId, 1);
    expect(() => addToCart(db, userA, appleId, 1)).toThrow(CommerceError);
    expect(() => updateCartQuantity(db, userA, appleId, 2)).toThrow(CommerceError);
    expect(getCart(db, userA)[0].quantity).toBe(1);

    saveCartItem(db, userA, appleId, 2);
    expect(() => checkout(db, userA)).toThrow(CommerceError);
    expect(getCart(db, userA)[0].quantity).toBe(2);
    expect(listOrders(db, userA)).toEqual([]);
  });

  it("개별 항목은 유효해도 전체 합계가 안전한 정수 범위를 넘으면 변경과 주문을 거부한다", () => {
    db.prepare("UPDATE products SET price_krw = ? WHERE id = ?")
      .run(Number.MAX_SAFE_INTEGER, appleId);
    addToCart(db, userA, appleId, 1);
    expect(() => addToCart(db, userA, chickenId, 1)).toThrow(CommerceError);
    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 1 }]);

    saveCartItem(db, userA, chickenId, 1);
    expect(() => checkout(db, userA)).toThrow(CommerceError);
    expect(getCart(db, userA)).toHaveLength(2);
    expect(listOrders(db, userA)).toEqual([]);
  });

  it.each(["order_item", "cart_clear"])(
    "%s 실패 시 주문 전체를 롤백하고 장바구니를 보존하며 재시도할 수 있다",
    (failure) => {
      addToCart(db, userA, appleId, 2);
      addToCart(db, userA, chickenId, 1);
      addToCart(db, userB, appleId, 5);
      const originalCart = getCart(db, userA);
      const trigger = failure === "order_item"
        ? `BEFORE INSERT ON order_items WHEN NEW.product_id = '${chickenId}'`
        : `BEFORE DELETE ON cart_items WHEN OLD.product_id = '${chickenId}'`;
      db.exec(`CREATE TEMP TRIGGER fail_purchase ${trigger}
        BEGIN SELECT RAISE(ABORT, 'purchase test failure'); END`);

      expect(() => checkout(db, userA)).toThrow("purchase test failure");
      expect(listOrders(db, userA)).toEqual([]);
      expect(db.prepare("SELECT COUNT(*) AS count FROM order_items").get()?.count).toBe(0);
      expect(getCart(db, userA)).toEqual(originalCart);
      expect(getCart(db, userB)[0].quantity).toBe(5);

      db.exec("DROP TRIGGER fail_purchase");
      const order = checkout(db, userA);
      expect(getOrder(db, userA, order.id)).toEqual(order);
      expect(order.totalKrw).toBe(18700);
      expect(getCart(db, userA)).toEqual([]);
    },
  );
});
