import type { PurchaseProduct, PurchaseState, CustomerSummary } from "../../commerce/types";
import { listActiveProducts } from "./catalog";
import { listCustomers } from "./customers";
import { getCouponOption, listCouponsForUser } from "./coupons";
import type { Order } from "./models";
import { getOrder } from "./orders";
import { getCartSummary } from "./purchase";
import { withCommerceDatabase } from "./runtime";
import { getSelectedUser } from "./selection";

export function getStorefrontData(selectedUserId?: string): {
  users: CustomerSummary[];
  initialState: PurchaseState;
} {
  return withCommerceDatabase((db) => {
    const user = getSelectedUser(db, selectedUserId);
    const cart = getCartSummary(db, user.id);

    return {
      users: listCustomers(db).map(({ id, name }) => ({ id, name })),
      initialState: {
        user: { id: user.id, name: user.name },
        coupons: listCouponsForUser(db, user.id).map((coupon) =>
          getCouponOption(coupon, cart.subtotalKrw, cart.items.length > 0)),
        cart: {
          items: cart.items.map(({ productId, name, unitPriceKrw, quantity, lineTotalKrw, activeStatus }) => ({
            productId, name, unitPriceKrw, quantity, lineTotalKrw, activeStatus,
          })),
          subtotalKrw: cart.subtotalKrw,
          discountKrw: cart.discountKrw,
          shippingKrw: cart.shippingKrw,
          shippingPolicy: cart.shippingPolicy,
          freeShippingRemainingKrw: cart.freeShippingRemainingKrw,
          totalKrw: cart.totalKrw,
          selectedCoupon: cart.selectedCoupon,
        },
      },
    };
  });
}

export function getProducts(): PurchaseProduct[] {
  return withCommerceDatabase((db) => (
    listActiveProducts(db).map(({ id, name, priceKrw, imageUrl, category }) => ({
      id,
      name,
      priceKrw,
      imageUrl,
      category: category!,
    }))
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
      ...order,
      items: order.items.map(({ productId, name, unitPriceKrw, quantity }) => ({
        productId, name, unitPriceKrw, quantity,
      })),
    };
  });
}
