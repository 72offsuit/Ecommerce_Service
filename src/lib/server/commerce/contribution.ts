import type { DatabaseSync } from "node:sqlite";
import { listMarketingCostEntries } from "./marketing-costs.ts";
import { assertAmount } from "./validation.ts";

export type ContributionReport = {
  orderCount: number;
  revenueKrw: number;
  cogsKrw: number;
  couponDiscountKrw: number;
  shippingSubsidyKrw: number;
  campaignCostKrw: number;
  messageCostKrw: number;
  contributionProfitKrw: number;
};

type OrderEconomics = {
  id: string;
  subtotalKrw: number | null;
  discountKrw: number | null;
  shippingKrw: number | null;
  totalKrw: number;
  feeKrw: number | null;
};

type ItemEconomics = {
  orderId: string;
  unitPriceKrw: number;
  unitCostKrw: number;
  quantity: number;
};

function addAmount(current: number, amount: number): number {
  return assertAmount(current + assertAmount(amount));
}

export function calculateContribution(db: DatabaseSync): ContributionReport {
  const orders = db.prepare(`
    SELECT orders.id, orders.subtotal_krw AS subtotalKrw,
      orders.discount_krw AS discountKrw,
      orders.shipping_krw AS shippingKrw,
      orders.total_krw AS totalKrw,
      order_shipping_snapshots.fee_krw AS feeKrw
    FROM orders LEFT JOIN order_shipping_snapshots
      ON order_shipping_snapshots.order_id = orders.id
  `).all() as OrderEconomics[];
  const items = db.prepare(`
    SELECT order_id AS orderId, unit_price_krw AS unitPriceKrw,
      unit_cost_krw AS unitCostKrw, quantity FROM order_items
  `).all() as ItemEconomics[];
  const itemSubtotals = new Map<string, number>();

  let revenueKrw = 0;
  let couponDiscountKrw = 0;
  let shippingSubsidyKrw = 0;
  let cogsKrw = 0;
  let campaignCostKrw = 0;
  let messageCostKrw = 0;

  for (const order of orders) {
    if (order.subtotalKrw === null || order.discountKrw === null
      || order.shippingKrw === null || order.feeKrw === null) {
      throw new Error("기여이익 계산에 필요한 주문 금액 또는 배송비 기록이 없습니다.");
    }
    const subtotalKrw = assertAmount(order.subtotalKrw);
    const discountKrw = assertAmount(order.discountKrw);
    const shippingKrw = assertAmount(order.shippingKrw);
    const feeKrw = assertAmount(order.feeKrw);
    if (assertAmount(subtotalKrw + shippingKrw - discountKrw) !== order.totalKrw
      || feeKrw < shippingKrw) {
      throw new Error("기여이익 계산에 필요한 주문 금액이 일치하지 않습니다.");
    }
  }

  for (const item of items) {
    cogsKrw = addAmount(cogsKrw, assertAmount(item.unitCostKrw * item.quantity));
    itemSubtotals.set(item.orderId, addAmount(
      itemSubtotals.get(item.orderId) ?? 0,
      assertAmount(item.unitPriceKrw * item.quantity),
    ));
  }

  for (const order of orders) {
    if (itemSubtotals.get(order.id) !== order.subtotalKrw) {
      throw new Error("주문 상품 합계와 매출 기록이 일치하지 않습니다.");
    }
    revenueKrw = addAmount(revenueKrw, order.subtotalKrw!);
    couponDiscountKrw = addAmount(couponDiscountKrw, order.discountKrw!);
    shippingSubsidyKrw = addAmount(shippingSubsidyKrw, order.feeKrw! - order.shippingKrw!);
  }

  for (const entry of listMarketingCostEntries(db)) {
    if (entry.kind === "campaign_fixed") {
      campaignCostKrw = addAmount(campaignCostKrw, entry.amountKrw);
    } else if (entry.kind === "message_sent") {
      messageCostKrw = addAmount(messageCostKrw, entry.amountKrw);
    }
  }

  return {
    orderCount: orders.length,
    revenueKrw,
    cogsKrw,
    couponDiscountKrw,
    shippingSubsidyKrw,
    campaignCostKrw,
    messageCostKrw,
    contributionProfitKrw: revenueKrw - cogsKrw - couponDiscountKrw
      - shippingSubsidyKrw - campaignCostKrw - messageCostKrw,
  };
}
