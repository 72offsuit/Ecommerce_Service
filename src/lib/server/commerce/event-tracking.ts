import type { DatabaseSync } from "node:sqlite";
import type { Order } from "./models";
import { getProductById } from "./catalog";
import { getCustomerById } from "./customers";
import { listCouponsForUser } from "./coupons";
import {
  bindPurchaseOrderId,
  getEventCouponIds,
  getEventProductId,
  reserveCheckoutOrderId,
} from "./event-ids";
import { recordEvents, type CommerceEventPayload } from "./event-log";
import { getCartSummary } from "./purchase";
import { withImmediateTransaction } from "./transaction";

function customerIdFor(db: DatabaseSync, userId: string): string {
  const customer = getCustomerById(db, userId);
  if (!customer) throw new Error("이벤트 고객을 찾을 수 없습니다.");
  return customer.customerId;
}

function pageTypeFor(pathname: string): CommerceEventPayload["page_type"] | null {
  if (pathname === "/") return "home";
  if (pathname === "/products") return "list";
  if (pathname === "/cart") return "cart";
  if (pathname === "/checkout") return "checkout";
  if (pathname === "/orders") return "history";
  if (/^\/orders\/[^/]+$/.test(pathname)) return "complete";
  if (/^\/products\/[^/]+$/.test(pathname)) return "detail";
  return null;
}

export function recordPageVisit(db: DatabaseSync, userId: string, pathname: string): void {
  const pageType = pageTypeFor(pathname);
  if (!pageType) return;

  withImmediateTransaction(db, () => {
    const customerId = customerIdFor(db, userId);
    const events: CommerceEventPayload[] = [{ event_type: "page_view", page_type: pageType }];
    if (pageType === "detail") {
      const productId = decodeURIComponent(pathname.slice("/products/".length));
      const product = getProductById(db, productId);
      if (!product?.activeStatus || !product.category) return;
      const eventProductId = getEventProductId(db, product.id);
      events[0] = {
        event_type: "page_view",
        page_type: pageType,
        product_id: eventProductId,
        category: product.category,
      };
      events.push({
        event_type: "product_view",
        page_type: pageType,
        product_id: eventProductId,
        category: product.category,
        unit_price: product.priceKrw,
      });
    }
    if (pageType === "checkout") {
      const cart = getCartSummary(db, userId);
      if (cart.items.length > 0 && cart.items.every((item) => item.activeStatus)) {
        const coupons = listCouponsForUser(db, userId);
        for (const coupon of coupons) {
          const ids = getEventCouponIds(db, coupon.id);
          events.push({
            event_type: "coupon_exposed",
            page_type: "checkout",
            coupon_id: ids.couponId,
            campaign_id: ids.campaignId,
          });
        }
        const orderId = reserveCheckoutOrderId(db, customerId);
        const selectedCouponId = cart.discountKrw > 0 && cart.selectedCoupon
          ? getEventCouponIds(db, cart.selectedCoupon.coupon.id).couponId
          : undefined;
        events.push({
          event_type: "checkout_start",
          page_type: "checkout",
          order_id: orderId,
          order_amount: cart.subtotalKrw - cart.discountKrw,
          ...(selectedCouponId ? { coupon_id: selectedCouponId } : {}),
        });
      }
    }
    recordEvents(db, customerId, events);
  });
}

export function recordSearch(db: DatabaseSync, userId: string): void {
  recordEvents(db, customerIdFor(db, userId), [{ event_type: "search", page_type: "search" }]);
}

export function recordCartChange(
  db: DatabaseSync,
  userId: string,
  eventType: "add_to_cart" | "remove_from_cart",
  productId: string,
  quantity: number,
  pageType: "home" | "list" | "detail" | "cart",
): void {
  withImmediateTransaction(db, () => {
    const product = getProductById(db, productId);
    if (!product?.category) throw new Error("이벤트 상품을 찾을 수 없습니다.");
    recordEvents(db, customerIdFor(db, userId), [{
      event_type: eventType,
      page_type: pageType,
      product_id: getEventProductId(db, productId),
      category: product.category,
      quantity,
      unit_price: product.priceKrw,
    }]);
  });
}

export function recordCouponClick(db: DatabaseSync, userId: string, couponId: string): void {
  withImmediateTransaction(db, () => {
    const ids = getEventCouponIds(db, couponId);
    recordEvents(db, customerIdFor(db, userId), [{
      event_type: "coupon_clicked",
      page_type: "checkout",
      coupon_id: ids.couponId,
      campaign_id: ids.campaignId,
    }]);
  });
}

export function recordPurchase(db: DatabaseSync, userId: string, order: Order): void {
  if (order.subtotalKrw === null || order.discountKrw === null) {
    throw new Error("구매 이벤트 금액이 없습니다.");
  }
  withImmediateTransaction(db, () => {
    const customerId = customerIdFor(db, userId);
    const orderId = bindPurchaseOrderId(db, customerId, order.id);
    // AI_ROI 이벤트 계약: order_amount = Σ(unit_price × quantity) − discount (배송비 제외)
    const orderAmount = order.subtotalKrw! - order.discountKrw!;
    const events: CommerceEventPayload[] = [];
    let couponId: string | undefined;
    let campaignId: string | undefined;
    if (order.coupon) {
      const ids = getEventCouponIds(db, order.coupon.id);
      couponId = ids.couponId;
      campaignId = ids.campaignId;
      events.push({
        event_type: "coupon_use",
        page_type: "complete",
        coupon_id: couponId,
        campaign_id: campaignId,
        order_id: orderId,
        order_amount: orderAmount,
      });
    }
    events.push({
      event_type: "purchase",
      page_type: "complete",
      order_id: orderId,
      order_amount: orderAmount,
      ...(couponId ? { coupon_id: couponId, campaign_id: campaignId } : {}),
    });
    recordEvents(db, customerId, events);
  });
}

export function recordBestEffort(record: () => void): void {
  try {
    record();
  } catch (error) {
    console.error("커머스 이벤트 기록에 실패했습니다.", error);
  }
}

export async function recordBestEffortAsync(record: () => Promise<void>): Promise<void> {
  try {
    await record();
  } catch (error) {
    console.error("커머스 이벤트 기록에 실패했습니다.", error);
  }
}
