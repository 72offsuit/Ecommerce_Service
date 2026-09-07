import type { PurchaseProduct, PurchaseState, TestUser } from "../../commerce/types";
import { listProducts, listUsers } from "./catalog";
import { listCouponsForUser } from "./coupons";
import type { Order } from "./models";
import { getOrder } from "./orders";
import { getCartSummary } from "./purchase";
import { withCommerceDatabase } from "./runtime";
import { getSelectedUser } from "./selection";

export function getStorefrontData(selectedUserId?: string): {
  users: TestUser[];
  initialState: PurchaseState;
} {
  return withCommerceDatabase((db) => {
    const user = getSelectedUser(db, selectedUserId);
    const cart = getCartSummary(db, user.id);

    return {
      users: listUsers(db).map(({ id, name }) => ({ id, name })),
      initialState: {
        user: { id: user.id, name: user.name },
        coupons: listCouponsForUser(db, user.id),
        cart: {
          items: cart.items.map(({ productId, name, unitPriceKrw, quantity, lineTotalKrw }) => ({
            productId, name, unitPriceKrw, quantity, lineTotalKrw,
          })),
          subtotalKrw: cart.subtotalKrw,
          discountKrw: cart.discountKrw,
          shippingKrw: cart.shippingKrw,
          totalKrw: cart.totalKrw,
          selectedCoupon: cart.selectedCoupon,
        },
      },
    };
  });
}

export function getProducts(): PurchaseProduct[] {
  return withCommerceDatabase((db) => (
    listProducts(db).map(({ id, name, priceKrw, imageUrl }) => ({ id, name, priceKrw, imageUrl }))
  ));
}

export function getProduct(productId: string): PurchaseProduct | null {
  return getProducts().find(({ id }) => id === productId) ?? null;
}

export function getOrderForUser(selectedUserId: string | undefined, orderId: string): Order | null {
  return withCommerceDatabase((db) => {
    const user = getSelectedUser(db, selectedUserId);
    const order = getOrder(db, user.id, orderId);

    if (!order) {
      return null;
    }

    return {
      id: order.id,
      userId: order.userId,
      createdAt: order.createdAt,
      subtotalKrw: order.subtotalKrw,
      discountKrw: order.discountKrw,
      shippingKrw: order.shippingKrw,
      totalKrw: order.totalKrw,
      coupon: order.coupon,
      items: order.items.map(({ productId, name, unitPriceKrw, quantity }) => ({
        productId, name, unitPriceKrw, quantity,
      })),
    };
  });
}
