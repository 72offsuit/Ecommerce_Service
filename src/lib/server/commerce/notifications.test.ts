// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "./database";
import { initializeDatabase } from "./initialize";
import { getNotificationInbox, selectNotification } from "./notifications";

const userA = "test-user-1";
const userB = "test-user-2";
const appleId = "dummyjson-16";
const chickenId = "dummyjson-19";
const sentAt = "2026-01-10T09:00:00.000+09:00";
const readAt = new Date("2026-01-11T00:00:00.000Z");

describe("재구매 알림함", () => {
  let db: DatabaseSync;
  let customerA: string;
  let customerB: string;

  beforeEach(() => {
    db = openDatabase(":memory:");
    initializeDatabase(db);
    customerA = (db.prepare("SELECT customer_id AS customerId FROM users WHERE id = ?")
      .get(userA) as { customerId: string }).customerId;
    customerB = (db.prepare("SELECT customer_id AS customerId FROM users WHERE id = ?")
      .get(userB) as { customerId: string }).customerId;
    db.prepare(`
      INSERT INTO marketing_campaigns (id, name, created_at)
      VALUES ('t4-test', 'T4', ?)
    `).run(sentAt);
  });

  afterEach(() => db.close());

  function addDelivery(
    id: string,
    userId: string,
    customerId: string,
    productIds: string[],
    status: "sent" | "failed" = "sent",
    timestamp = sentAt,
  ): void {
    const orderId = `order-${id}`;
    db.prepare(`
      INSERT INTO orders (id, user_id, created_at, total_krw)
      VALUES (?, ?, ?, 3900)
    `).run(orderId, userId, timestamp);
    for (const productId of productIds) {
      db.prepare(`
        INSERT INTO order_items (
          order_id, product_id, name, unit_price_krw, unit_cost_krw, quantity
        ) VALUES (?, ?, '주문 당시 상품명', 3900, 2800, 1)
      `).run(orderId, productId);
    }
    db.prepare(`
      INSERT INTO repurchase_reminder_deliveries (
        id, campaign_id, customer_id, last_order_id, average_cycle_ms,
        recommended_at, status, attempted_at, sent_at, failure_reason
      ) VALUES (?, 't4-test', ?, ?, 86400000, ?, ?, ?, ?, ?)
    `).run(
      id, customerId, orderId, timestamp, status, timestamp,
      status === "sent" ? timestamp : null,
      status === "failed" ? "전송 실패" : null,
    );
  }

  it("고객별 성공 원장의 모든 주문 상품을 스냅샷 이름과 현재 판매 상태로 반환한다", () => {
    addDelivery("a-older", userA, customerA, [appleId],
      "sent", "2026-01-09T09:00:00.000+09:00");
    addDelivery("a-first", userA, customerA, [appleId, chickenId]);
    addDelivery("a-second", userA, customerA, [chickenId]);
    addDelivery("a-failed", userA, customerA, [appleId], "failed");
    addDelivery("b-sent", userB, customerB, [appleId]);
    db.prepare("UPDATE products SET name = '현재 변경된 이름', active_status = 0 WHERE id = ?")
      .run(chickenId);

    const inbox = getNotificationInbox(db, userA, customerA);
    expect(inbox.unreadCount).toBe(3);
    expect(inbox.notifications.map(({ id }) => id))
      .toEqual(["a-second", "a-first", "a-older"]);
    expect(inbox.notifications[1]).toEqual({
      id: "a-first",
      sentAt,
      readAt: null,
      products: [
        { id: appleId, name: "주문 당시 상품명", activeStatus: true },
        { id: chickenId, name: "주문 당시 상품명", activeStatus: false },
      ],
    });
    expect(getNotificationInbox(db, userB, customerB).notifications.map(({ id }) => id))
      .toEqual(["b-sent"]);
    expect(getNotificationInbox(db, userA, customerB)).toEqual({
      notifications: [],
      unreadCount: 0,
    });
  });

  it("선택 시 전체 알림을 한 번 읽고 상품 상세 경로와 최신 개수를 반환한다", () => {
    addDelivery("a-sent", userA, customerA, [appleId, chickenId]);
    addDelivery("a-other", userA, customerA, [appleId]);

    expect(selectNotification(db, userA, customerA, "a-sent", appleId, readAt))
      .toEqual({ href: `/products/${appleId}`, unreadCount: 1, unavailable: false });
    expect(getNotificationInbox(db, userA, customerA).notifications.find(({ id }) => id === "a-sent")?.readAt)
      .toBe("2026-01-11T09:00:00.000+09:00");

    const later = new Date("2026-01-12T00:00:00.000Z");
    expect(selectNotification(db, userA, customerA, "a-sent", chickenId, later))
      .toEqual({ href: `/products/${chickenId}`, unreadCount: 1, unavailable: false });
    expect(db.prepare("SELECT read_at AS readAt FROM repurchase_reminder_reads WHERE delivery_id = ?")
      .get("a-sent")).toEqual({ readAt: "2026-01-11T09:00:00.000+09:00" });
    expect(db.prepare("SELECT COUNT(*) AS count FROM repurchase_reminder_reads").get())
      .toEqual({ count: 1 });
  });

  it("다른 고객, 실패 원장, 존재하지 않는 알림과 주문 밖 상품을 같은 오류로 거부한다", () => {
    addDelivery("a-sent", userA, customerA, [appleId]);
    addDelivery("a-failed", userA, customerA, [appleId], "failed");
    addDelivery("b-sent", userB, customerB, [appleId]);

    for (const [id, productId] of [
      ["b-sent", appleId],
      ["a-failed", appleId],
      ["missing", appleId],
      ["a-sent", chickenId],
    ] as const) {
      expect(() => selectNotification(db, userA, customerA, id, productId, readAt))
        .toThrow("알림을 확인할 수 없습니다.");
    }
    expect(db.prepare("SELECT COUNT(*) AS count FROM repurchase_reminder_reads").get())
      .toEqual({ count: 0 });
  });

  it("선택 직전 판매 상태를 확인하고 판매 중단 상품 선택과 전부 판매 중단을 읽음 처리한다", () => {
    addDelivery("mixed", userA, customerA, [appleId, chickenId]);
    addDelivery("all-inactive", userA, customerA, [chickenId]);
    db.prepare("UPDATE products SET active_status = 0 WHERE id = ?").run(chickenId);

    expect(selectNotification(db, userA, customerA, "mixed", chickenId, readAt))
      .toEqual({ href: null, unreadCount: 1, unavailable: true });
    expect(() => selectNotification(db, userA, customerA, "mixed", null, readAt))
      .toThrow("알림을 확인할 수 없습니다.");
    expect(selectNotification(db, userA, customerA, "all-inactive", null, readAt))
      .toEqual({ href: null, unreadCount: 0, unavailable: true });
    db.prepare("UPDATE products SET active_status = 0 WHERE id = ?").run(appleId);
    expect(selectNotification(db, userA, customerA, "mixed", appleId, readAt))
      .toEqual({ href: null, unreadCount: 0, unavailable: true });
  });

  it("읽음 저장 실패 시 변경 없이 롤백하고 재시도할 수 있다", () => {
    addDelivery("a-sent", userA, customerA, [appleId]);
    db.exec(`
      CREATE TRIGGER fail_read BEFORE INSERT ON repurchase_reminder_reads
      BEGIN SELECT RAISE(ABORT, 'read unavailable'); END;
    `);

    expect(() => selectNotification(db, userA, customerA, "a-sent", appleId, readAt))
      .toThrow("read unavailable");
    expect(getNotificationInbox(db, userA, customerA).unreadCount).toBe(1);
    db.exec("DROP TRIGGER fail_read");
    expect(selectNotification(db, userA, customerA, "a-sent", appleId, readAt).unreadCount)
      .toBe(0);
  });

  it("기존 성공 원장은 읽지 않음으로 표시하고 반복 초기화해도 읽음과 원장을 보존한다", () => {
    addDelivery("legacy-sent", userA, customerA, [appleId]);
    db.exec("DROP TABLE repurchase_reminder_reads");
    initializeDatabase(db);
    expect(getNotificationInbox(db, userA, customerA).unreadCount).toBe(1);

    selectNotification(db, userA, customerA, "legacy-sent", appleId, readAt);
    initializeDatabase(db);
    initializeDatabase(db);
    expect(getNotificationInbox(db, userA, customerA).unreadCount).toBe(0);
    expect(db.prepare("SELECT status FROM repurchase_reminder_deliveries WHERE id = 'legacy-sent'")
      .get()).toEqual({ status: "sent" });
    expect(db.prepare("SELECT read_at AS readAt FROM repurchase_reminder_reads").get())
      .toEqual({ readAt: "2026-01-11T09:00:00.000+09:00" });
  });

  it("조회와 읽음이 발송 원장, 메시지 비용, push 이벤트를 추가하지 않는다", () => {
    addDelivery("a-sent", userA, customerA, [appleId]);
    const count = (table: string) => (
      db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }
    ).count;
    const before = [
      count("repurchase_reminder_deliveries"),
      count("marketing_cost_entries"),
      count("event_records"),
    ];
    getNotificationInbox(db, userA, customerA);
    selectNotification(db, userA, customerA, "a-sent", appleId, readAt);
    expect([
      count("repurchase_reminder_deliveries"),
      count("marketing_cost_entries"),
      count("event_records"),
    ]).toEqual(before);
  });
});
