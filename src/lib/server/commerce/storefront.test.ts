import { mkdtempSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCart } from "./cart";
import { createCustomer } from "./customers";
import { setCartCoupon } from "./coupons";
import { listOrders } from "./orders";
import { addToCart, checkout } from "./purchase";
import { withCommerceDatabase } from "./runtime";
import { getOrderForUser, getProduct, getProducts, getStorefrontData } from "./storefront";

const userA = "test-user-1";
const userB = "test-user-2";
const appleId = "dummyjson-16";
const chickenId = "dummyjson-19";
const tokenA = "a".repeat(43);
const tokenB = "b".repeat(43);
const tokenExtra = "c".repeat(43);

function mapSession(db: DatabaseSync, token: string, userId: string) {
  db.prepare("INSERT INTO browser_sessions (token_hash, user_id) VALUES (?, ?)")
    .run(createHash("sha256").update(token).digest("hex"), userId);
}

function expectPlainSerializable(value: unknown): void {
  expect(JSON.parse(JSON.stringify(value))).toEqual(value);
  if (value === null || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    value.forEach(expectPlainSerializable);
    return;
  }
  expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
  Object.values(value).forEach(expectPlainSerializable);
}

describe("스토어 페이지 조회", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "commerce-storefront-"));
    vi.stubEnv("ECOMMERCE_DB_PATH", join(directory, "commerce.sqlite"));
    withCommerceDatabase((db) => {
      mapSession(db, tokenA, userA);
      mapSession(db, tokenB, userB);
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it("사용자와 장바구니의 모든 중첩 객체를 일반 객체로 반환한다", () => {
    withCommerceDatabase((db) => addToCart(db, userA, appleId, 2));
    const data = getStorefrontData(tokenA);

    expect(Object.keys(data.initialState.user).sort()).toEqual(["id", "name"]);
    expect(data.initialState).toMatchObject({
      user: { id: userA, name: "고객 A" },
      coupons: [],
      cart: {
        items: [{ productId: appleId, quantity: 2, lineTotalKrw: 7800 }],
        subtotalKrw: 7800,
        discountKrw: 0,
        shippingKrw: 3000,
        totalKrw: 10800,
        selectedCoupon: null,
      },
    });
    expectPlainSerializable(data);
  });

  it("사용자 보유 쿠폰과 선택에 따른 서버 계산 결과를 반환한다", () => {
    withCommerceDatabase((db) => {
      addToCart(db, userB, appleId, 8);
      setCartCoupon(db, userB, "fixed-3000");
    });

    expect(getStorefrontData(tokenB).initialState).toMatchObject({
      user: { id: userB },
      coupons: [
        { coupon: { id: "fixed-3000", kind: "fixed", amountKrw: 3000 }, applicable: true },
        { coupon: { id: "rate-10", kind: "rate", rateBps: 1000 }, applicable: true },
      ],
      cart: {
        subtotalKrw: 31200,
        discountKrw: 3000,
        totalKrw: 31200,
        selectedCoupon: { coupon: { id: "fixed-3000" }, applicable: true },
      },
    });
    expectPlainSerializable(getStorefrontData(tokenB));
  });

  it("세션이 없거나 예전 사용자 ID이면 조회를 거부하고 고객별 장바구니를 구분한다", () => {
    withCommerceDatabase((db) => {
      addToCart(db, userA, appleId, 1);
      addToCart(db, userB, chickenId, 2);
    });

    expect(() => getStorefrontData(undefined)).toThrow("고객 세션을 확인하지 못했습니다");
    expect(() => getStorefrontData(userA)).toThrow("고객 세션을 확인하지 못했습니다");
    expect(getStorefrontData(tokenA).initialState.cart.totalKrw).toBe(6900);
    expect(getStorefrontData(tokenB).initialState).toMatchObject({
      user: { id: userB }, cart: { totalKrw: 18800 },
    });
  });

  it("상품 목록과 상세에 화면용 필드만 반환하며 없는 상품은 null이다", () => {
    const products = getProducts();
    expect(products).toHaveLength(40);
    for (const product of products) {
      expect(Object.keys(product).sort()).toEqual(["category", "id", "imageUrl", "name", "priceKrw"]);
    }
    expectPlainSerializable(products);
    expect(getProduct(appleId)).toEqual(products.find(({ id }) => id === appleId));
    expectPlainSerializable(getProduct(appleId));
    expect(getProduct("missing-product")).toBeNull();
  });

  it("판매중단 상품을 목록과 상세 계약에서 숨긴다", () => {
    withCommerceDatabase((db) => {
      db.prepare("UPDATE products SET active_status = 0 WHERE id = ?").run(appleId);
    });

    expect(getProducts()).toHaveLength(39);
    expect(getProducts().some(({ id }) => id === appleId)).toBe(false);
    expect(getProduct(appleId)).toBeNull();
    expect(getProduct("dummyjson-43")).toBeNull();
  });

  it("선택한 사용자의 주문만 반환하고 다른 사용자 또는 없는 주문은 null이다", () => {
    const order = withCommerceDatabase((db) => {
      addToCart(db, userA, appleId, 1);
      return checkout(db, userA);
    });

    expect(getOrderForUser(tokenA, order.id)).toEqual(order);
    expect(() => getOrderForUser(undefined, order.id)).toThrow("고객 세션을 확인하지 못했습니다");
    expect(() => getOrderForUser(userA, order.id)).toThrow("고객 세션을 확인하지 못했습니다");
    expect(getOrderForUser(tokenB, order.id)).toBeNull();
    expect(getOrderForUser(tokenA, "missing-order")).toBeNull();
    expectPlainSerializable(getOrderForUser(tokenA, order.id));
  });

  it("추가 고객을 식별자로 조회하고 해당 고객의 장바구니와 주문만 반환한다", () => {
    const { customer, order } = withCommerceDatabase((db) => {
      const customer = createCustomer(db, {
        id: "user-4",
        name: "추가 고객",
        signupDate: "2026-09-01T00:00:00+09:00",
      });
      mapSession(db, tokenExtra, customer.id);
      addToCart(db, customer.id, appleId, 1);
      const order = checkout(db, customer.id);
      addToCart(db, customer.id, chickenId, 2);
      return { customer, order };
    });

    const data = getStorefrontData(tokenExtra);
    expect(data.initialState.user).toEqual({ id: customer.id, name: customer.name });
    expect(data.initialState.cart.items).toMatchObject([{ productId: chickenId, quantity: 2 }]);
    expect(getStorefrontData(tokenA).initialState.cart.items).toEqual([]);
    expect(getOrderForUser(tokenExtra, order.id)).toEqual(order);
    expect(getOrderForUser(tokenA, order.id)).toBeNull();
    expectPlainSerializable(data);
  });

  it("조회 시 기존 데이터와 주문 당시 상품 이름 및 가격을 보존한다", () => {
    const order = withCommerceDatabase((db) => {
      addToCart(db, userA, appleId, 2);
      addToCart(db, userB, chickenId, 3);
      return checkout(db, userA);
    });
    withCommerceDatabase((db) => {
      db.prepare("UPDATE products SET name = ?, price_krw = ? WHERE id = ?")
        .run("변경된 사과", 9000, appleId);
      db.prepare("UPDATE users SET name = ? WHERE id = ?").run("변경된 사용자", userB);
    });

    expect(getProduct(appleId)).toMatchObject({ name: "변경된 사과", priceKrw: 9000 });
    expect(getProducts()).toHaveLength(40);
    expect(getStorefrontData(tokenB).initialState).toMatchObject({
      user: { id: userB, name: "변경된 사용자" },
      cart: { items: [{ productId: chickenId, quantity: 3 }], totalKrw: 26700 },
    });
    expect(getOrderForUser(tokenA, order.id)).toEqual(order);
    expect(getOrderForUser(tokenA, order.id)?.items[0]).toMatchObject({
      name: "사과", unitPriceKrw: 3900, quantity: 2,
    });
    withCommerceDatabase((db) => {
      expect(getCart(db, userA)).toEqual([]);
      expect(getCart(db, userB)).toEqual([{ userId: userB, productId: chickenId, quantity: 3 }]);
      expect(listOrders(db, userA)).toEqual([order]);
    });
  });

  it("주문 완료 조회는 현재 쿠폰 마스터가 아닌 주문 스냅샷을 반환한다", () => {
    const order = withCommerceDatabase((db) => {
      addToCart(db, userB, appleId, 8);
      setCartCoupon(db, userB, "fixed-3000");
      return checkout(db, userB);
    });
    withCommerceDatabase((db) => {
      db.prepare("UPDATE coupons SET name = ?, amount_krw = ? WHERE id = ?")
        .run("변경된 쿠폰", 1000, "fixed-3000");
    });

    expect(getOrderForUser(tokenB, order.id)).toEqual(order);
    expect(getOrderForUser(tokenB, order.id)).toMatchObject({
      subtotalKrw: 31200,
      discountKrw: 3000,
      shippingKrw: 3000,
      totalKrw: 31200,
      coupon: { id: "fixed-3000", name: "3,000원 할인 쿠폰", amountKrw: 3000, minimumOrderAmountKrw: 30000 },
    });
  });
});
