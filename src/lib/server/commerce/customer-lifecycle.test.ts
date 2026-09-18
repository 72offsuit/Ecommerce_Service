// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getCustomerLifecycle } from "./customer-lifecycle";
import { createCustomer, getCustomerById } from "./customers";
import { openDatabase } from "./database";
import { CommerceError } from "./errors";
import { initializeDatabase } from "./initialize";
import { addToCart, checkout } from "./purchase";

const userId = "lifecycle-customer";
const signupDate = "2026-01-01T00:00:00.000+09:00";

describe("고객 구매 라이프사이클", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(":memory:");
    initializeDatabase(db);
    createCustomer(db, { id: userId, name: "추가 고객", signupDate });
  });

  afterEach(() => {
    db.close();
  });

  function insertOrder(id: string, createdAt: string, customerUserId = userId) {
    db.prepare(`
      INSERT INTO orders (id, user_id, created_at, total_krw)
      VALUES (?, ?, ?, 3900)
    `).run(id, customerUserId, createdAt);
  }

  it("구매 전 고객은 가입일과 고객 ID만 있고 구매일은 비어 있다", () => {
    expect(getCustomerLifecycle(db, userId)).toEqual({
      customerId: getCustomerById(db, userId)!.customerId,
      signupDate,
      firstPurchaseAt: null,
      firstRepurchaseAt: null,
      lastPurchaseAt: null,
      orderCount: 0,
    });
  });

  it("한 번 구매한 고객의 첫 구매와 최근 구매는 같고 재구매는 없다", () => {
    insertOrder("first", "2026-01-02T16:00:00.000Z");

    expect(getCustomerLifecycle(db, userId)).toMatchObject({
      firstPurchaseAt: "2026-01-03T01:00:00.000+09:00",
      firstRepurchaseAt: null,
      lastPurchaseAt: "2026-01-03T01:00:00.000+09:00",
      orderCount: 1,
    });
  });

  it("서로 다른 시간대의 주문을 실제 시각순으로 집계한다", () => {
    insertOrder("last", "2026-01-02T08:30:00-07:00");
    insertOrder("first", "2026-01-02T23:30:00+09:00");
    insertOrder("second", "2026-01-02T15:00:00Z");

    expect(getCustomerLifecycle(db, userId)).toMatchObject({
      firstPurchaseAt: "2026-01-02T23:30:00.000+09:00",
      firstRepurchaseAt: "2026-01-03T00:00:00.000+09:00",
      lastPurchaseAt: "2026-01-03T00:30:00.000+09:00",
      orderCount: 3,
    });
  });

  it("같은 순간의 별도 주문도 두 번째 구매로 센다", () => {
    insertOrder("second", "2026-01-03T00:00:00+09:00");
    insertOrder("first", "2026-01-02T15:00:00Z");

    expect(getCustomerLifecycle(db, userId)).toMatchObject({
      firstPurchaseAt: "2026-01-03T00:00:00.000+09:00",
      firstRepurchaseAt: "2026-01-03T00:00:00.000+09:00",
      lastPurchaseAt: "2026-01-03T00:00:00.000+09:00",
      orderCount: 2,
    });
  });

  it("금액 내역이 미상인 구형 주문도 집계하고 원본 날짜와 금액을 보존한다", () => {
    insertOrder("legacy", "2026-01-02T15:00:00Z");
    const before = db.prepare("SELECT * FROM orders WHERE id = 'legacy'").get();

    expect(getCustomerLifecycle(db, userId).orderCount).toBe(1);
    expect(db.prepare("SELECT * FROM orders WHERE id = 'legacy'").get()).toEqual(before);
    expect(before).toMatchObject({ subtotal_krw: null, discount_krw: null, shipping_krw: null });
  });

  it("다른 고객의 주문은 집계하지 않는다", () => {
    insertOrder("other", "2026-01-01T00:00:00Z", "test-user-1");
    insertOrder("mine", "2026-01-02T00:00:00Z");

    expect(getCustomerLifecycle(db, userId)).toMatchObject({ orderCount: 1, firstRepurchaseAt: null });
    expect(getCustomerLifecycle(db, "test-user-1").firstPurchaseAt)
      .toBe("2026-01-01T09:00:00.000+09:00");
  });

  it("가입일을 모르는 고객은 구매 이력이 있어도 가입일을 추정하지 않는다", () => {
    db.prepare("UPDATE users SET signup_date = NULL WHERE id = ?").run(userId);
    insertOrder("first", "2026-01-02T00:00:00Z");

    expect(getCustomerLifecycle(db, userId)).toMatchObject({ signupDate: null, orderCount: 1 });
  });

  it("추가 고객의 실제 결제 완료 결과를 재구매 집계에 반영한다", () => {
    addToCart(db, userId, "dummyjson-16", 1);
    const first = checkout(db, userId);
    addToCart(db, userId, "dummyjson-16", 2);
    const second = checkout(db, userId);
    const lifecycle = getCustomerLifecycle(db, userId);

    expect(lifecycle.orderCount).toBe(2);
    expect(Date.parse(lifecycle.firstPurchaseAt!)).toBe(Date.parse(first.createdAt));
    expect(Date.parse(lifecycle.firstRepurchaseAt!)).toBe(Date.parse(second.createdAt));
    expect(lifecycle.lastPurchaseAt).toBe(lifecycle.firstRepurchaseAt);
    expect(getCustomerLifecycle(db, "test-user-1").orderCount).toBe(0);
  });

  it("존재하지 않는 고객은 도메인 오류로 거부한다", () => {
    expect(() => getCustomerLifecycle(db, "missing")).toThrow(CommerceError);
  });
});
