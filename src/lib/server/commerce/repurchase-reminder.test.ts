// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "./database";
import { getEventCampaignId } from "./event-ids";
import { listEventRecords } from "./event-log";
import { initializeDatabase } from "./initialize";
import {
  CAMPAIGN_FIXED_COST_KRW,
  listMarketingCostEntries,
  MESSAGE_COST_KRW,
} from "./marketing-costs";
import { dispatchDueRepurchaseReminders } from "./repurchase-reminder";

const userA = "test-user-1";
const userB = "test-user-2";
const dayMs = 24 * 60 * 60 * 1000;

describe("T4 재구매 리마인더", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(":memory:");
    initializeDatabase(db);
  });

  afterEach(() => db.close());

  function insertPurchase(
    orderId: string,
    createdAt: string,
    productIds: string[],
    userId = userA,
  ): void {
    db.prepare(`
      INSERT INTO orders (id, user_id, created_at, total_krw)
      VALUES (?, ?, ?, 3900)
    `).run(orderId, userId, createdAt);
    const insertItem = db.prepare(`
      INSERT INTO order_items (
        order_id, product_id, name, unit_price_krw, unit_cost_krw, quantity
      ) VALUES (?, ?, '재구매 상품', 3900, 2800, 1)
    `);
    for (const productId of productIds) insertItem.run(orderId, productId);
  }

  function t4CampaignId(now: Date): string {
    return getEventCampaignId(db, "treatment:T4", now);
  }

  it("고객 전체 주문 간격 평균으로 마지막 주문 상품 집합에 리마인더 한 건을 발송한다", () => {
    insertPurchase("order-1", "2026-01-01T00:00:00.000Z", ["dummyjson-16"]);
    insertPurchase("order-2", "2026-01-03T00:00:00.000Z", ["dummyjson-17"]);
    insertPurchase("order-3", "2026-01-07T00:00:00.000Z", ["dummyjson-19", "dummyjson-20"]);
    const now = new Date("2026-01-10T00:00:00.000Z");

    expect(dispatchDueRepurchaseReminders(db, now, (candidate) => {
      expect(db.prepare(`
        SELECT status FROM repurchase_reminder_deliveries
        WHERE campaign_id = ? AND customer_id = ? AND last_order_id = ?
      `).get(candidate.campaignId, candidate.customerId, candidate.lastOrderId))
        .toEqual({ status: "sent" });
    })).toEqual({ sent: 1, failed: 0, skippedDuplicate: 0 });

    const campaignId = t4CampaignId(now);
    expect(db.prepare(`
      SELECT campaign_id AS campaignId, customer_id AS customerId,
        last_order_id AS lastOrderId, average_cycle_ms AS averageCycleMs,
        recommended_at AS recommendedAt, status,
        attempted_at AS attemptedAt, sent_at AS sentAt, failure_reason AS failureReason
      FROM repurchase_reminder_deliveries
    `).get()).toEqual({
      campaignId,
      customerId: expect.stringMatching(/^C\d{8}$/),
      lastOrderId: "order-3",
      averageCycleMs: 3 * dayMs,
      recommendedAt: "2026-01-10T09:00:00.000+09:00",
      status: "sent",
      attemptedAt: "2026-01-10T09:00:00.000+09:00",
      sentAt: "2026-01-10T09:00:00.000+09:00",
      failureReason: null,
    });
    expect(db.prepare("PRAGMA table_info(repurchase_reminder_deliveries)").all()
      .some((column) => (column as { name: string }).name === "product_id")).toBe(false);
    expect(db.prepare(`
      SELECT product_id AS productId FROM order_items WHERE order_id = ? ORDER BY product_id
    `).all("order-3")).toEqual([
      { productId: "dummyjson-19" },
      { productId: "dummyjson-20" },
    ]);
    expect(listMarketingCostEntries(db).filter(({ campaignId: id, kind }) => (
      id === campaignId && kind === "campaign_fixed"
    ))).toEqual([expect.objectContaining({ amountKrw: CAMPAIGN_FIXED_COST_KRW })]);
    expect(listMarketingCostEntries(db).filter(({ kind }) => kind === "message_sent"))
      .toEqual([expect.objectContaining({ campaignId, amountKrw: MESSAGE_COST_KRW })]);
    expect(listEventRecords(db).filter(({ event_type }) => event_type === "push_sent"))
      .toEqual([expect.objectContaining({ campaign_id: campaignId, treatment_id: "T4" })]);
  });

  it("여러 고객의 주문 주기를 서로 섞지 않고 고객당 한 건씩 처리한다", () => {
    insertPurchase("a-1", "2026-01-01T00:00:00.000Z", ["dummyjson-16"], userA);
    insertPurchase("a-2", "2026-01-03T00:00:00.000Z", ["dummyjson-17"], userA);
    insertPurchase("b-1", "2026-01-01T00:00:00.000Z", ["dummyjson-19"], userB);
    insertPurchase("b-2", "2026-01-05T00:00:00.000Z", ["dummyjson-20"], userB);

    expect(dispatchDueRepurchaseReminders(db, new Date("2026-01-09T00:00:00.000Z")))
      .toEqual({ sent: 2, failed: 0, skippedDuplicate: 0 });
    expect(db.prepare(`
      SELECT last_order_id AS lastOrderId, average_cycle_ms AS averageCycleMs
      FROM repurchase_reminder_deliveries ORDER BY last_order_id
    `).all()).toEqual([
      { lastOrderId: "a-2", averageCycleMs: 2 * dayMs },
      { lastOrderId: "b-2", averageCycleMs: 4 * dayMs },
    ]);
  });

  it("대상이 없으면 T4 캠페인과 고정비를 만들지 않는다", () => {
    insertPurchase("zero-1", "2026-01-01T00:00:00.000Z", ["dummyjson-16"]);
    insertPurchase("zero-2", "2026-01-01T00:00:00.000Z", ["dummyjson-17"]);
    insertPurchase("single", "2026-01-02T00:00:00.000Z", ["dummyjson-19"], userB);
    const now = new Date("2026-02-01T00:00:00.000Z");

    expect(dispatchDueRepurchaseReminders(db, now))
      .toEqual({ sent: 0, failed: 0, skippedDuplicate: 0 });
    const campaignId = t4CampaignId(now);
    expect(db.prepare("SELECT 1 FROM marketing_campaigns WHERE id = ?").get(campaignId))
      .toBeUndefined();
    expect(listMarketingCostEntries(db).some(({ campaignId: id }) => id === campaignId))
      .toBe(false);
  });

  it("마지막 주문의 모든 상품이 판매 중단이면 대상에서 제외한다", () => {
    const inactiveProductId = (db.prepare(
      "SELECT id FROM products WHERE active_status = 0 LIMIT 1",
    ).get() as { id: string }).id;
    insertPurchase("order-1", "2026-01-01T00:00:00.000Z", ["dummyjson-16"]);
    insertPurchase("order-2", "2026-01-02T00:00:00.000Z", [inactiveProductId]);

    expect(dispatchDueRepurchaseReminders(db, new Date("2026-01-03T00:00:00.000Z")))
      .toEqual({ sent: 0, failed: 0, skippedDuplicate: 0 });
  });

  it("동일 캠페인·고객·마지막 주문 주기를 다시 발송하지 않는다", () => {
    insertPurchase("order-1", "2026-01-01T00:00:00.000Z", ["dummyjson-16"]);
    insertPurchase("order-2", "2026-01-02T00:00:00.000Z", ["dummyjson-17"]);
    const now = new Date("2026-01-03T00:00:00.000Z");

    expect(dispatchDueRepurchaseReminders(db, now).sent).toBe(1);
    expect(dispatchDueRepurchaseReminders(db, now))
      .toEqual({ sent: 0, failed: 0, skippedDuplicate: 1 });
    const campaignId = t4CampaignId(now);
    expect(listMarketingCostEntries(db).filter(({ campaignId: id, kind }) => (
      id === campaignId && kind === "campaign_fixed"
    ))).toHaveLength(1);
    expect(listMarketingCostEntries(db).filter(({ kind }) => kind === "message_sent"))
      .toHaveLength(1);
    expect(listEventRecords(db).filter(({ event_type }) => event_type === "push_sent"))
      .toHaveLength(1);
  });

  it("모의 발송 실패를 보존하고 다음 실행에서 다시 시도한다", () => {
    insertPurchase("order-1", "2026-01-01T00:00:00.000Z", ["dummyjson-16"]);
    insertPurchase("order-2", "2026-01-02T00:00:00.000Z", ["dummyjson-17"]);
    const now = new Date("2026-01-03T00:00:00.000Z");

    expect(dispatchDueRepurchaseReminders(db, now, () => {
      throw new Error("simulated failure");
    })).toEqual({ sent: 0, failed: 1, skippedDuplicate: 0 });
    expect(db.prepare(`
      SELECT status, sent_at AS sentAt, failure_reason AS failureReason
      FROM repurchase_reminder_deliveries
    `).get()).toEqual({ status: "failed", sentAt: null, failureReason: "simulated failure" });
    expect(listMarketingCostEntries(db).filter(({ kind }) => kind === "message_sent"))
      .toEqual([]);
    expect(listEventRecords(db).filter(({ event_type }) => event_type === "push_sent"))
      .toEqual([]);
    const campaignId = t4CampaignId(now);
    expect(listMarketingCostEntries(db).filter(({ campaignId: id, kind }) => (
      id === campaignId && kind === "campaign_fixed"
    ))).toHaveLength(1);

    expect(dispatchDueRepurchaseReminders(db, now))
      .toEqual({ sent: 1, failed: 0, skippedDuplicate: 0 });
    expect(db.prepare(`
      SELECT status FROM repurchase_reminder_deliveries ORDER BY status
    `).all()).toEqual([{ status: "failed" }, { status: "sent" }]);
    expect(dispatchDueRepurchaseReminders(db, now))
      .toEqual({ sent: 0, failed: 0, skippedDuplicate: 1 });
  });

  it("push 이벤트 기록 실패는 sent 원장과 메시지 비용을 함께 롤백한다", () => {
    insertPurchase("order-1", "2026-01-01T00:00:00.000Z", ["dummyjson-16"]);
    insertPurchase("order-2", "2026-01-02T00:00:00.000Z", ["dummyjson-17"]);
    db.exec(`
      CREATE TRIGGER fail_push_event BEFORE INSERT ON event_records
      WHEN json_extract(NEW.payload_json, '$.event_type') = 'push_sent'
      BEGIN SELECT RAISE(ABORT, 'push event unavailable'); END;
    `);

    expect(dispatchDueRepurchaseReminders(db, new Date("2026-01-03T00:00:00.000Z")))
      .toEqual({ sent: 0, failed: 1, skippedDuplicate: 0 });
    expect(db.prepare(`
      SELECT status, sent_at AS sentAt, failure_reason AS failureReason
      FROM repurchase_reminder_deliveries
    `).get()).toEqual({
      status: "failed",
      sentAt: null,
      failureReason: "push event unavailable",
    });
    expect(listMarketingCostEntries(db).filter(({ kind }) => kind === "message_sent"))
      .toEqual([]);
    expect(listEventRecords(db).filter(({ event_type }) => event_type === "push_sent"))
      .toEqual([]);
  });
});
