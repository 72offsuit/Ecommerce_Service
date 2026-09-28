// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBrowserSession } from "./browser-session";
import { calculateContribution } from "./contribution";
import { setCartCoupon } from "./coupons";
import { openDatabase } from "./database";
import { listEventRecords } from "./event-log";
import { recordPurchase } from "./event-tracking";
import { buildExchangeBundle, buildExchangeManifest } from "./exchange-export";
import { initializeDatabase } from "./initialize";
import { addToCart, checkout } from "./purchase";

describe("AI_ROI 교환 파일 내보내기", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(":memory:");
    initializeDatabase(db);
  });

  afterEach(() => db.close());

  function purchase(items: [string, number][], couponId?: string) {
    const { customer } = createBrowserSession(db);
    for (const [productId, quantity] of items) addToCart(db, customer.id, productId, quantity);
    if (couponId) setCartCoupon(db, customer.id, couponId);
    const order = checkout(db, customer.id);
    recordPurchase(db, customer.id, order);
    return { customer, order };
  }

  it("주문을 구매 이벤트와 같은 ID·금액으로 내보내고 금액 등식이 성립한다", () => {
    const { customer, order } = purchase([["dummyjson-16", 8], ["dummyjson-19", 1]], "rate-10");
    const bundle = buildExchangeBundle(db);
    const purchaseEvent = listEventRecords(db).find((record) => record.event_type === "purchase")!;

    expect(bundle.orders).toHaveLength(1);
    const [exported] = bundle.orders;
    expect(exported.order_id).toBe(purchaseEvent.order_id);
    expect(exported.customer_id).toBe(customer.customerId);
    expect(exported.order_amount).toBe(purchaseEvent.order_amount);
    expect(exported.discount).toBe(order.discountKrw);
    expect(exported.discount).toBeGreaterThan(0);
    expect(exported.shipping_charged).toBe(order.shippingKrw);
    expect(exported.ordered_at).toMatch(/\+09:00$/);

    const items = bundle.order_items.filter((item) => item.order_id === exported.order_id);
    expect(items.map((item) => item.line_no)).toEqual([1, 2]);
    const itemTotal = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
    expect(exported.order_amount).toBe(itemTotal - exported.discount);
    for (const item of items) expect(item.product_id).toMatch(/^P\d{4}$/);
  });

  it("상품 원가가 바뀌어도 과거 주문의 품목 원가와 줄 번호는 그대로다", () => {
    purchase([["dummyjson-16", 2], ["dummyjson-19", 1]]);
    const before = buildExchangeBundle(db).order_items;
    db.prepare("UPDATE products SET unit_cost_krw = unit_cost_krw + 100 WHERE id IN (?, ?)")
      .run("dummyjson-16", "dummyjson-19");
    const after = buildExchangeBundle(db);

    expect(after.order_items).toEqual(before);
    const catalogCost = after.catalog.find((row) => row.product_id === before[0].product_id)!.unit_cost;
    expect(catalogCost).not.toBe(before.find((item) => item.product_id === before[0].product_id)!.unit_cost);
  });

  it("품목 원가 합계가 기여이익 리포트의 COGS와 같다", () => {
    purchase([["dummyjson-16", 3]], "rate-10");
    purchase([["dummyjson-19", 2], ["dummyjson-16", 1]]);
    const bundle = buildExchangeBundle(db);
    const cogs = bundle.order_items.reduce((sum, item) => sum + item.unit_cost * item.quantity, 0);
    const report = calculateContribution(db);

    expect(cogs).toBe(report.cogsKrw);
    expect(bundle.orders.reduce((sum, row) => sum + row.discount, 0)).toBe(report.couponDiscountKrw);
    expect(bundle.orders.reduce((sum, row) => sum + row.shipping_fee - row.shipping_charged, 0))
      .toBe(report.shippingSubsidyKrw);
  });

  it("고객을 가입일과 함께 이벤트 고객 ID로 내보낸다", () => {
    const { customer } = purchase([["dummyjson-16", 1]]);
    const exported = buildExchangeBundle(db).customers.find((row) => row.customer_id === customer.customerId);
    expect(exported?.signup_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("구매 이벤트 ID가 없는 주문이 있으면 0이나 새 ID로 메우지 않고 실패한다", () => {
    const { customer } = createBrowserSession(db);
    addToCart(db, customer.id, "dummyjson-16", 1);
    checkout(db, customer.id);

    expect(() => buildExchangeBundle(db)).toThrow("구매 이벤트 주문 ID가 없는 주문 1건");
  });

  it("매니페스트가 계약 판·전량 방식·파일별 행 수를 싣는다", () => {
    purchase([["dummyjson-16", 1]]);
    const now = new Date("2026-09-28T00:00:00.000Z");
    const bundle = buildExchangeBundle(db, now);
    const manifest = buildExchangeManifest(bundle, now, "abc123");

    expect(manifest).toMatchObject({
      contract: "commerce-exchange/v1",
      source_commit: "abc123",
      generated_at: "2026-09-28T09:00:00.000+09:00",
      mode: "full",
      files: { "orders.jsonl": 1, "order_items.jsonl": 1 },
    });
  });
});
