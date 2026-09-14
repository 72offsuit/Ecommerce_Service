import type { DatabaseSync } from "node:sqlite";
import type { CartSummary } from "../../commerce/types.ts";
import { getCart, removeCartItem, saveCartItem } from "./cart.ts";
import { getSelectedCoupon } from "./coupons.ts";
import { CommerceError } from "./errors.ts";
import type { Coupon, Order } from "./models.ts";
import { saveOrder } from "./orders.ts";
import { calculateShipping, getShippingPolicy } from "./shipping.ts";
import { withImmediateTransaction } from "./transaction.ts";
import { assertActiveProduct, assertAmount, assertProduct, assertQuantity, assertUser } from "./validation.ts";

function calculateDiscount(subtotalKrw: number, coupon: Coupon | null): number {
  if (!coupon) {
    return 0;
  }
  if (coupon.kind === "fixed") {
    return assertAmount(Math.min(subtotalKrw, coupon.amountKrw));
  }
  const quotient = Math.floor(subtotalKrw / 10000);
  const remainder = subtotalKrw % 10000;
  return assertAmount(
    quotient * coupon.rateBps + Math.floor(remainder * coupon.rateBps / 10000),
  );
}

export function getCartSummary(db: DatabaseSync, userId: string): CartSummary {
  assertUser(db, userId);
  const items = getCart(db, userId).map(({ productId, quantity }) => {
    const product = assertProduct(db, productId);
    assertQuantity(quantity);
    return {
      productId,
      name: product.name,
      unitPriceKrw: product.priceKrw,
      quantity,
      lineTotalKrw: assertAmount(product.priceKrw * quantity),
      activeStatus: product.activeStatus,
    };
  });
  const subtotalKrw = items.reduce((total, item) => assertAmount(total + item.lineTotalKrw), 0);
  const coupon = getSelectedCoupon(db, userId);
  const discountKrw = calculateDiscount(subtotalKrw, coupon);
  const shippingPolicy = getShippingPolicy();
  const { shippingKrw, freeShippingRemainingKrw } = calculateShipping(
    subtotalKrw,
    items.length,
    shippingPolicy,
  );
  const totalKrw = assertAmount(assertAmount(subtotalKrw + shippingKrw) - discountKrw);
  return {
    items,
    subtotalKrw,
    discountKrw,
    shippingKrw,
    shippingPolicy,
    freeShippingRemainingKrw,
    totalKrw,
    selectedCoupon: coupon
      ? {
          coupon,
          applicable: items.length > 0,
          ...(items.length === 0
            ? { unavailableReason: "상품을 담으면 쿠폰 할인이 적용됩니다." }
            : {}),
        }
      : null,
  };
}

export function addToCart(
  db: DatabaseSync,
  userId: string,
  productId: string,
  quantity: number,
): CartSummary {
  return withImmediateTransaction(db, () => {
    assertUser(db, userId);
    assertActiveProduct(db, productId);
    assertQuantity(quantity);
    const existing = getCart(db, userId).find((item) => item.productId === productId);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    assertQuantity(nextQuantity);
    saveCartItem(db, userId, productId, nextQuantity);
    return getCartSummary(db, userId);
  });
}

export function updateCartQuantity(
  db: DatabaseSync,
  userId: string,
  productId: string,
  quantity: number,
): CartSummary {
  return withImmediateTransaction(db, () => {
    assertUser(db, userId);
    assertActiveProduct(db, productId);
    assertQuantity(quantity);
    if (!getCart(db, userId).some((item) => item.productId === productId)) {
      throw new CommerceError("장바구니에 담긴 상품을 찾을 수 없습니다.");
    }
    saveCartItem(db, userId, productId, quantity);
    return getCartSummary(db, userId);
  });
}

export function removeFromCart(
  db: DatabaseSync,
  userId: string,
  productId: string,
): CartSummary {
  return withImmediateTransaction(db, () => {
    assertUser(db, userId);
    assertProduct(db, productId);
    removeCartItem(db, userId, productId);
    return getCartSummary(db, userId);
  });
}

export function checkout(db: DatabaseSync, userId: string): Order {
  return withImmediateTransaction(db, () => {
    const cart = getCartSummary(db, userId);
    if (cart.items.length === 0) {
      throw new CommerceError("장바구니에 상품을 담아 주세요.");
    }
    if (cart.items.some((item) => !item.activeStatus)) {
      throw new CommerceError("판매가 종료된 상품을 삭제한 뒤 주문해 주세요.");
    }
    const order = saveOrder(db, {
      userId,
      subtotalKrw: cart.subtotalKrw,
      discountKrw: cart.discountKrw,
      shippingKrw: cart.shippingKrw,
      shippingPolicy: cart.shippingPolicy,
      totalKrw: cart.totalKrw,
      coupon: cart.discountKrw > 0 ? cart.selectedCoupon?.coupon ?? null : null,
      items: cart.items.map(({ productId, name, unitPriceKrw, quantity }) => ({
        productId, name, unitPriceKrw, quantity,
      })),
    });
    db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM cart_coupons WHERE user_id = ?").run(userId);
    return order;
  });
}
