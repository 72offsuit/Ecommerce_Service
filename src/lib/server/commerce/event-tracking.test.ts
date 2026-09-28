// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBrowserSession } from "./browser-session";
import { openDatabase } from "./database";
import { getEventCampaignId, getEventCouponIds, getEventProductId } from "./event-ids";
import { listEventRecords } from "./event-log";
import {
  recordCartChange,
  recordCouponClick,
  recordPageVisit,
  recordPurchase,
  recordSearch,
} from "./event-tracking";
import { initializeDatabase } from "./initialize";
import { addToCart, checkout, removeFromCart } from "./purchase";
import { setCartCoupon } from "./coupons";

describe("커머스 이벤트 계측", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(":memory:");
    initializeDatabase(db);
  });

  afterEach(() => db.close());

  it("전체 상품 방문과 목록 담기를 list로 기록하고 홈 담기를 구분한다", () => {
    const { customer } = createBrowserSession(db);
    recordPageVisit(db, customer.id, "/");
    recordCartChange(db, customer.id, "add_to_cart", "dummyjson-16", 1, "home");
    recordPageVisit(db, customer.id, "/products");
    recordCartChange(db, customer.id, "add_to_cart", "dummyjson-19", 1, "list");

    expect(listEventRecords(db).filter((record) => record.event_type === "page_view")
      .map((record) => record.page_type)).toEqual(["home", "list"]);
    expect(listEventRecords(db).filter((record) => record.event_type === "add_to_cart")
      .map((record) => record.page_type)).toEqual(["home", "list"]);
  });

  it("상품·쿠폰·캠페인 ID를 영구 매핑하고 초기화를 반복해도 바꾸지 않는다", () => {
    const productId = getEventProductId(db, "dummyjson-16");
    const coupon = getEventCouponIds(db, "rate-10");
    const reminderCampaignId = getEventCampaignId(
      db,
      "repurchase-reminder:20260920",
      new Date("2026-09-20T00:00:00+09:00"),
    );
    expect(productId).toMatch(/^P\d{4}$/);
    expect(coupon.couponId).toMatch(/^CPN-[A-Z0-9]{6}$/);
    expect(coupon.campaignId).toMatch(/^CMP-\d{8}-\d{3}$/);
    expect(reminderCampaignId).toMatch(/^CMP-\d{8}-\d{3}$/);
    expect(reminderCampaignId).not.toBe(coupon.campaignId);

    initializeDatabase(db);
    expect(getEventProductId(db, "dummyjson-16")).toBe(productId);
    expect(getEventCouponIds(db, "rate-10")).toEqual(coupon);
    expect(getEventCampaignId(db, "repurchase-reminder:20260920"))
      .toBe(reminderCampaignId);
    expect(getEventProductId(db, "dummyjson-17")).not.toBe(productId);
  });

  it("초기 개발 DB의 외래 키 매핑을 이벤트와 ID를 보존하며 마이그레이션한다", () => {
    const { customer } = createBrowserSession(db);
    recordPageVisit(db, customer.id, "/");
    const before = listEventRecords(db);
    const productId = getEventProductId(db, "dummyjson-16");
    const couponIds = getEventCouponIds(db, "rate-10");
    db.exec(`
      ALTER TABLE event_product_ids RENAME TO event_product_ids_prior;
      CREATE TABLE event_product_ids (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id TEXT NOT NULL UNIQUE REFERENCES products(id)
      ) STRICT;
      INSERT INTO event_product_ids SELECT * FROM event_product_ids_prior;
      DROP TABLE event_product_ids_prior;
      ALTER TABLE event_coupon_ids RENAME TO event_coupon_ids_prior;
      CREATE TABLE event_coupon_ids (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        coupon_id TEXT NOT NULL UNIQUE REFERENCES coupons(id),
        campaign_day TEXT NOT NULL
      ) STRICT;
      INSERT INTO event_coupon_ids SELECT * FROM event_coupon_ids_prior;
      DROP TABLE event_coupon_ids_prior;
    `);
    initializeDatabase(db);
    expect(db.prepare("PRAGMA foreign_key_list(event_product_ids)").all()).toEqual([]);
    expect(db.prepare("PRAGMA foreign_key_list(event_coupon_ids)").all()).toEqual([]);
    expect(getEventProductId(db, "dummyjson-16")).toBe(productId);
    expect(getEventCouponIds(db, "rate-10")).toEqual(couponIds);
    expect(listEventRecords(db)).toEqual(before);
  });

  it("실제 구매 흐름 12종을 기록하고 주문 ID·금액과 쿠폰 매핑을 일치시킨다", () => {
    const { customer } = createBrowserSession(db);
    const userId = customer.id;

    recordPageVisit(db, userId, "/");
    recordSearch(db, userId);
    recordPageVisit(db, userId, "/products/dummyjson-16");
    addToCart(db, userId, "dummyjson-16", 1);
    recordCartChange(db, userId, "add_to_cart", "dummyjson-16", 1, "detail");
    removeFromCart(db, userId, "dummyjson-16");
    recordCartChange(db, userId, "remove_from_cart", "dummyjson-16", 1, "cart");
    addToCart(db, userId, "dummyjson-16", 8);
    recordCartChange(db, userId, "add_to_cart", "dummyjson-16", 8, "home");
    recordPageVisit(db, userId, "/checkout");
    setCartCoupon(db, userId, "rate-10");
    recordCouponClick(db, userId, "rate-10");
    const order = checkout(db, userId);
    recordPurchase(db, userId, order);
    recordPageVisit(db, userId, `/orders/${order.id}`);

    const records = listEventRecords(db);
    const types = new Set(records.map((record) => record.event_type));
    expect(types).toEqual(new Set([
      "session_start", "page_view", "search", "product_view", "add_to_cart",
      "remove_from_cart", "checkout_start", "purchase", "coupon_exposed",
      "coupon_clicked", "coupon_use",
    ]));
    expect(records.every((record) => record.customer_id === customer.customerId)).toBe(true);
    expect(records.every((record) => record.timestamp.endsWith("+09:00"))).toBe(true);
    expect(records.every((record) => record.session_id !== undefined
      && /^S-C\d{8}-\d{13}$/.test(record.session_id))).toBe(true);
    expect(records.every((record) => record.session_duration === undefined)).toBe(true);

    const checkoutStart = records.find((record) => record.event_type === "checkout_start")!;
    const couponUse = records.find((record) => record.event_type === "coupon_use")!;
    const purchase = records.find((record) => record.event_type === "purchase")!;
    expect(checkoutStart.order_id).toMatch(/^O\d{8}-\d{6}$/);
    expect(couponUse.order_id).toBe(checkoutStart.order_id);
    expect(purchase.order_id).toBe(checkoutStart.order_id);
    expect(checkoutStart.order_amount).toBe(31200);
    expect(order.subtotalKrw).toBe(31200);
    expect(order.discountKrw).toBe(3120);
    expect(order.totalKrw).toBe(31080);
    expect(couponUse.order_amount).toBe(28080);
    expect(purchase.order_amount).toBe(28080);
    expect(purchase.order_amount).toBe(order.subtotalKrw! - order.discountKrw!);
    expect(purchase.order_amount).not.toBe(order.subtotalKrw);
    expect(purchase.order_amount).not.toBe(order.totalKrw);
    expect(purchase).not.toHaveProperty("product_id");
    expect(purchase).not.toHaveProperty("quantity");
    expect(purchase.coupon_id).toBe(couponUse.coupon_id);
    expect(purchase.campaign_id).toBe(couponUse.campaign_id);
    expect(records.find((record) => record.event_type === "coupon_exposed")?.campaign_id)
      .toMatch(/^CMP-\d{8}-\d{3}$/);

    const final = listEventRecords(db, new Date(Date.now() + 31 * 60 * 1000));
    expect(final.at(-1)?.session_duration).toBeGreaterThanOrEqual(0);
    expect(final.slice(0, -1).every((record) => record.session_duration === undefined)).toBe(true);
  });

  it("쿠폰이 선택된 결제 재진입에서는 할인 후 상품 합계를 기록한다", () => {
    const { customer } = createBrowserSession(db);
    addToCart(db, customer.id, "dummyjson-16", 8);
    setCartCoupon(db, customer.id, "rate-10");

    recordPageVisit(db, customer.id, "/checkout");

    const checkoutStart = listEventRecords(db)
      .find((record) => record.event_type === "checkout_start");
    expect(checkoutStart).toMatchObject({
      order_amount: 28080,
      coupon_id: getEventCouponIds(db, "rate-10").couponId,
    });
  });
});
