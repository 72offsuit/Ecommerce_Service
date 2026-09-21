// @vitest-environment node

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { calculateContribution } from "./contribution";
import { openDatabase } from "./database";
import { initializeDatabase } from "./initialize";
import { MARKETING_COST_POLICY_VERSION, MESSAGE_COST_KRW } from "./marketing-costs";
import { saveOrder } from "./orders";

describe("기여이익", () => {
  let directory: string;
  let db: DatabaseSync;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "commerce-contribution-"));
    db = openDatabase(join(directory, "commerce.sqlite"));
    initializeDatabase(db);
  });

  afterEach(() => {
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it("시드 쿠폰 캠페인 비용은 주문 전에도 발생하고 재초기화해도 중복되지 않는다", () => {
    expect(calculateContribution(db)).toEqual({
      orderCount: 0,
      revenueKrw: 0,
      cogsKrw: 0,
      couponDiscountKrw: 0,
      shippingSubsidyKrw: 0,
      campaignCostKrw: 300_000,
      messageCostKrw: 0,
      contributionProfitKrw: -300_000,
    });
    initializeDatabase(db);
    expect(calculateContribution(db).campaignCostKrw).toBe(300_000);
  });

  it("할인 전 소계와 주문 시 원가로 계산하고 쿠폰·배송·메시지 비용을 한 번씩 차감한다", () => {
    const appleCost = db.prepare("SELECT unit_cost_krw AS cost FROM products WHERE id = ?")
      .get("dummyjson-16") as { cost: number };
    const chickenCost = db.prepare("SELECT unit_cost_krw AS cost FROM products WHERE id = ?")
      .get("dummyjson-19") as { cost: number };
    saveOrder(db, {
      userId: "test-user-2",
      subtotalKrw: 15_700,
      discountKrw: 1_570,
      shippingKrw: 0,
      totalKrw: 14_130,
      shippingPolicy: {
        feeKrw: 3_000,
        freeShippingThresholdKrw: 40_000,
        qualificationBasis: "subtotal_before_discount",
      },
      coupon: {
        id: "rate-10", name: "10% 할인 쿠폰", kind: "rate", rateBps: 1_000,
        minimumOrderAmountKrw: 0, validFrom: null, validTo: null,
      },
      items: [
        { productId: "dummyjson-16", name: "사과", unitPriceKrw: 3_900, quantity: 2 },
        { productId: "dummyjson-19", name: "닭고기", unitPriceKrw: 7_900, quantity: 1 },
      ],
    });
    db.prepare(`
      INSERT INTO marketing_cost_entries (
        id, campaign_id, kind, source_id, amount_krw, policy_version, occurred_at
      ) VALUES (?, ?, 'message_sent', ?, ?, ?, ?)
    `).run(
      "message-cost:test", "seed-coupon:rate-10", "message:test", MESSAGE_COST_KRW,
      MARKETING_COST_POLICY_VERSION, "2026-09-20T00:00:00.000Z",
    );

    const cogsKrw = appleCost.cost * 2 + chickenCost.cost;
    const expectedProfit = 15_700 - cogsKrw - 1_570 - 3_000 - 300_000 - 30;
    expect(calculateContribution(db)).toEqual({
      orderCount: 1,
      revenueKrw: 15_700,
      cogsKrw,
      couponDiscountKrw: 1_570,
      shippingSubsidyKrw: 3_000,
      campaignCostKrw: 300_000,
      messageCostKrw: 30,
      contributionProfitKrw: expectedProfit,
    });

    db.prepare("UPDATE products SET unit_cost_krw = 0 WHERE id IN (?, ?)")
      .run("dummyjson-16", "dummyjson-19");
    expect(calculateContribution(db).cogsKrw).toBe(cogsKrw);
  });

  it("주문 상품 소계와 저장된 금액이 다르면 계산을 중단한다", () => {
    const order = saveOrder(db, {
      userId: "test-user-1",
      subtotalKrw: 3_900,
      discountKrw: 0,
      shippingKrw: 3_000,
      totalKrw: 6_900,
      shippingPolicy: {
        feeKrw: 3_000,
        freeShippingThresholdKrw: 40_000,
        qualificationBasis: "subtotal_before_discount",
      },
      coupon: null,
      items: [{ productId: "dummyjson-16", name: "사과", unitPriceKrw: 3_900, quantity: 1 }],
    });
    db.prepare("UPDATE orders SET subtotal_krw = 4000, total_krw = 7000 WHERE id = ?")
      .run(order.id);
    expect(() => calculateContribution(db)).toThrow("주문 상품 합계와 매출 기록이 일치하지 않습니다.");
  });
});
