// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBrowserSession, findBrowserCustomer } from "./browser-session";
import { getCart } from "./cart";
import { getCustomerById, listCustomers } from "./customers";
import { openDatabase } from "./database";
import { initializeDatabase } from "./initialize";
import { listOrders } from "./orders";
import { addToCart, checkout } from "./purchase";
import { getBrowserCustomer } from "./selection";

describe("브라우저 고객 세션", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(":memory:");
    initializeDatabase(db);
  });

  afterEach(() => db.close());

  it("브라우저마다 서로 다른 고객을 만들고 같은 토큰으로 재조회한다", () => {
    const first = createBrowserSession(db);
    const second = createBrowserSession(db);

    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.token).not.toBe(second.token);
    expect(first.customer.id).not.toBe(second.customer.id);
    expect(first.customer.customerId).toMatch(/^C\d{8}$/);
    expect(first.customer.customerId).not.toBe(second.customer.customerId);
    expect(first.customer.signupDate).toMatch(/\+09:00$/);
    expect(findBrowserCustomer(db, first.token)).toEqual(first.customer);
    expect(findBrowserCustomer(db, second.token)).toEqual(second.customer);
    expect(db.prepare("SELECT token_hash FROM browser_sessions WHERE user_id = ?")
      .get(first.customer.id)).not.toEqual({ token_hash: first.token });
    expect(db.prepare("SELECT coupon_id FROM user_coupons WHERE user_id = ? ORDER BY coupon_id")
      .all(first.customer.id)).toEqual([
        { coupon_id: "fixed-3000" },
        { coupon_id: "fixed-7000" },
        { coupon_id: "rate-10" },
      ]);
    initializeDatabase(db);
    expect(findBrowserCustomer(db, first.token)).toEqual(first.customer);
    expect(getCustomerById(db, "test-user-1")).not.toBeNull();
  });

  it("구형 사용자 ID와 무효 토큰으로 시드 고객을 선택하지 못한다", () => {
    const previousCustomers = listCustomers(db);
    const session = createBrowserSession(db);

    for (const token of [undefined, "test-user-1", "commerce-test-user", "x".repeat(43)]) {
      expect(findBrowserCustomer(db, token)).toBeNull();
      expect(() => getBrowserCustomer(db, token)).toThrow("고객 세션을 확인하지 못했습니다");
    }
    expect(getBrowserCustomer(db, session.token)).toEqual(session.customer);
    for (const customer of previousCustomers) {
      expect(getCustomerById(db, customer.id)).toEqual(customer);
    }
  });

  it("세션 고객의 장바구니와 주문을 다른 브라우저 고객에게 노출하지 않는다", () => {
    const first = createBrowserSession(db);
    const second = createBrowserSession(db);
    addToCart(db, first.customer.id, "dummyjson-16", 2);
    const order = checkout(db, first.customer.id);

    expect(getCart(db, first.customer.id)).toEqual([]);
    expect(getCart(db, second.customer.id)).toEqual([]);
    expect(listOrders(db, first.customer.id)).toEqual([order]);
    expect(listOrders(db, second.customer.id)).toEqual([]);
    expect(getBrowserCustomer(db, first.token).id).toBe(first.customer.id);
    expect(getBrowserCustomer(db, second.token).id).toBe(second.customer.id);
  });
});
