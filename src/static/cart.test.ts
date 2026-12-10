import { describe, expect, it } from "vitest";
import { calculateShipping, getShippingPolicy } from "@/lib/server/commerce/shipping";
import type { PurchaseProduct } from "@/lib/commerce/types";
import { MAX_ITEM_QUANTITY } from "@/lib/server/commerce/quantity";
import { buildState, changeCart, staticShipping } from "./cart";
import { staticProducts } from "./catalog";

const policy = getShippingPolicy();
const products: PurchaseProduct[] = [
  { id: "a", name: "사과", priceKrw: 3900, imageUrl: "/images/a.webp", category: "fresh_food" },
  { id: "b", name: "소고기", priceKrw: 15900, imageUrl: "/images/b.webp", category: "fresh_food" },
];

describe("정적 미리보기의 장바구니", () => {
  it("배송비 계산이 서버 판의 규칙과 같다", () => {
    for (const subtotal of [0, 1, 3900, policy.freeShippingThresholdKrw - 1, policy.freeShippingThresholdKrw, 99000]) {
      for (const itemCount of [0, 1, 3]) {
        expect(staticShipping(subtotal, itemCount, policy)).toEqual(calculateShipping(subtotal, itemCount, policy));
      }
    }
    const free = { ...policy, feeKrw: 0 };
    expect(staticShipping(1000, 1, free)).toEqual(calculateShipping(1000, 1, free));
  });

  it("빈 장바구니는 금액이 모두 0 이고 쿠폰이 없다", () => {
    const { cart, coupons } = buildState(products, policy, new Map());
    expect(cart.items).toEqual([]);
    expect([cart.subtotalKrw, cart.discountKrw, cart.shippingKrw, cart.totalKrw]).toEqual([0, 0, 0, 0]);
    expect(cart.selectedCoupon).toBeNull();
    expect(coupons).toEqual([]);
  });

  it("담기 · 수량 바꾸기 · 빼기가 합계에 반영된다", () => {
    const first = changeCart(products, policy, new Map(), { kind: "add", productId: "a", quantity: 2 });
    expect(first.result).toMatchObject({ ok: true });
    const second = changeCart(products, policy, first.lines, { kind: "add", productId: "a", quantity: 1 });
    const third = changeCart(products, policy, second.lines, { kind: "set", productId: "a", quantity: 5 });
    const fourth = changeCart(products, policy, third.lines, { kind: "add", productId: "b", quantity: 2 });
    if (!fourth.result.ok) throw new Error("담기가 실패했다");

    const { cart } = fourth.result.state;
    expect(cart.items.map(({ productId, quantity, lineTotalKrw }) => [productId, quantity, lineTotalKrw]))
      .toEqual([["a", 5, 19500], ["b", 2, 31800]]);
    expect(cart.subtotalKrw).toBe(51300);
    expect(cart.shippingKrw).toBe(calculateShipping(51300, 2, policy).shippingKrw);
    expect(cart.totalKrw).toBe(51300 + cart.shippingKrw);

    const removed = changeCart(products, policy, fourth.lines, { kind: "remove", productId: "b" });
    if (!removed.result.ok) throw new Error("빼기가 실패했다");
    expect(removed.result.state.cart.subtotalKrw).toBe(19500);
    expect(removed.result.state.cart.shippingKrw).toBe(calculateShipping(19500, 1, policy).shippingKrw);
  });

  it("없는 상품과 범위를 벗어난 수량은 거절하고 장바구니를 바꾸지 않는다", () => {
    const lines = new Map([["a", MAX_ITEM_QUANTITY]]);
    for (const change of [
      { kind: "add", productId: "없는-상품", quantity: 1 },
      { kind: "add", productId: "a", quantity: 1 },
      { kind: "add", productId: "b", quantity: 0 },
      { kind: "set", productId: "a", quantity: 0 },
      { kind: "set", productId: "a", quantity: MAX_ITEM_QUANTITY + 1 },
      { kind: "set", productId: "a", quantity: 1.5 },
    ] as const) {
      const outcome = changeCart(products, policy, lines, change);
      expect(outcome.result.ok).toBe(false);
      expect(outcome.lines).toBe(lines);
    }
  });
});

describe("정적 미리보기의 상품", () => {
  it("시드의 판매 중 상품만 쓰고 주소가 겹치지 않는다", () => {
    const list = staticProducts();
    expect(list.length).toBeGreaterThan(0);
    expect(new Set(list.map(({ id }) => id)).size).toBe(list.length);
    for (const product of list) {
      expect(product.priceKrw).toBeGreaterThan(0);
      expect(product.imageUrl).toMatch(/^\/images\/products\/.+\.webp$/);
    }
  });
});
