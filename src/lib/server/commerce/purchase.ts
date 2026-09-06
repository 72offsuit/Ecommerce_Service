import type { DatabaseSync } from "node:sqlite";
import type { CartSummary } from "../../commerce/types.ts";
import { getCart, removeCartItem, saveCartItem } from "./cart.ts";
import { CommerceError } from "./errors.ts";
import type { Order } from "./models.ts";
import { saveOrder } from "./orders.ts";
import { withImmediateTransaction } from "./transaction.ts";
import { assertAmount, assertProduct, assertQuantity, assertUser } from "./validation.ts";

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
    };
  });
  const subtotalKrw = items.reduce((total, item) => assertAmount(total + item.lineTotalKrw), 0);
  return { items, subtotalKrw, shippingKrw: 0, totalKrw: subtotalKrw };
}

export function addToCart(
  db: DatabaseSync,
  userId: string,
  productId: string,
  quantity: number,
): CartSummary {
  return withImmediateTransaction(db, () => {
    assertUser(db, userId);
    assertProduct(db, productId);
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
    assertProduct(db, productId);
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
    const order = saveOrder(db, {
      userId,
      totalKrw: cart.totalKrw,
      items: cart.items.map(({ productId, name, unitPriceKrw, quantity }) => ({
        productId, name, unitPriceKrw, quantity,
      })),
    });
    db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(userId);
    return order;
  });
}
