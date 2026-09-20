// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "./database.ts";
import {
  initializeEventLog,
  listEventRecords,
  recordEvents,
} from "./event-log.ts";

const customerId = "C00000001";
const firstAt = new Date("2026-09-20T01:02:03.004Z");

describe("커머스 이벤트 로그", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(":memory:");
    initializeEventLog(db);
  });

  afterEach(() => db.close());

  it("KST 타임스탬프, UUID v4, 세션 ID와 허용된 필드만 기록한다", () => {
    const sessionId = recordEvents(db, customerId, [{
      event_type: "product_view",
      page_type: "detail",
      product_id: "P0001",
      category: "fresh_food",
      unit_price: 5000,
    }], firstAt);
    const records = listEventRecords(db, firstAt);

    expect(sessionId).toBe(`S-${customerId}-${firstAt.getTime()}`);
    expect(records).toHaveLength(2);
    expect(records.map(({ event_type }) => event_type))
      .toEqual(["session_start", "product_view"]);
    for (const record of records) {
      expect(record.event_id)
        .toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(record.customer_id).toBe(customerId);
      expect(record.session_id).toBe(sessionId);
      expect(record.timestamp).toBe("2026-09-20T10:02:03.004+09:00");
      expect(record).not.toHaveProperty("session_duration");
      expect(record).not.toHaveProperty("ordinal");
    }
    expect(records[0].page_type).toBe("detail");
    expect(records[1]).toMatchObject({
      product_id: "P0001",
      category: "fresh_food",
      unit_price: 5000,
    });
    expect(Object.keys(records[1])).toEqual([
      "event_id", "customer_id", "session_id", "timestamp", "event_type",
      "page_type", "product_id", "category", "unit_price",
    ]);
  });

  it("30분 미만 활동은 같은 세션으로 묶고 경계 시점에 종료한 뒤 재방문을 기록한다", () => {
    const first = recordEvents(db, customerId, [{
      event_type: "page_view",
      page_type: "home",
    }], firstAt);
    const secondAt = new Date(firstAt.getTime() + 29 * 60_000);
    expect(recordEvents(db, customerId, [{
      event_type: "search",
      page_type: "search",
    }], secondAt)).toBe(first);
    expect(listEventRecords(db, new Date(secondAt.getTime() + 30 * 60_000 - 1))
      .every((record) => record.session_duration === undefined)).toBe(true);

    const returnAt = new Date(secondAt.getTime() + 30 * 60_000);
    const second = recordEvents(db, customerId, [{
      event_type: "page_view",
      page_type: "history",
    }], returnAt);
    const records = listEventRecords(db, returnAt);

    expect(second).toBe(`S-${customerId}-${returnAt.getTime()}`);
    expect(second).not.toBe(first);
    expect(records.map(({ event_type }) => event_type))
      .toEqual([
        "session_start", "page_view", "search",
        "session_start", "return_visit", "page_view",
      ]);
    expect(records[2].session_duration).toBe(29 * 60);
    expect(records[3].page_type).toBe("history");
    expect(records[4].page_type).toBe("history");
    expect(records.slice(3).every((record) => record.session_duration === undefined)).toBe(true);
    expect(db.prepare("SELECT closed_at_ms FROM event_sessions WHERE session_id = ?")
      .get(first)).toEqual({ closed_at_ms: returnAt.getTime() });
  });

  it("종료된 세션의 마지막 이벤트에만 체류 시간을 더하고 원본 JSON은 수정하지 않는다", () => {
    recordEvents(db, customerId, [{
      event_type: "coupon_exposed",
      coupon_id: "CPN-000001",
      campaign_id: "CMP-20260920-001",
    }, {
      event_type: "checkout_start",
      page_type: "checkout",
      order_id: "O20260920-000001",
      order_amount: 5000,
    }], firstAt);
    const laterAt = new Date(firstAt.getTime() + 5_500);
    recordEvents(db, customerId, [{
      event_type: "page_view",
      page_type: "cart",
    }], laterAt);
    const stored = db.prepare("SELECT payload_json FROM event_records ORDER BY ordinal")
      .all() as { payload_json: string }[];

    const records = listEventRecords(db, new Date(laterAt.getTime() + 30 * 60_000));

    expect(records).toHaveLength(4);
    expect(records[1].event_type).toBe("coupon_exposed");
    expect(records.slice(0, -1).every((record) => record.session_duration === undefined))
      .toBe(true);
    expect(records.at(-1)?.session_duration).toBe(5);
    expect(db.prepare("SELECT payload_json FROM event_records ORDER BY ordinal").all())
      .toEqual(stored);
  });

  it("기록 행의 수정과 삭제를 거부하고 초기화를 다시 실행해도 기록을 보존한다", () => {
    recordEvents(db, customerId, [{ event_type: "page_view", page_type: "home" }], firstAt);
    initializeEventLog(db);
    expect(() => db.prepare("UPDATE event_records SET timestamp_ms = 0").run())
      .toThrow("append-only");
    expect(() => db.prepare("DELETE FROM event_records").run())
      .toThrow("append-only");
    expect(db.prepare("SELECT COUNT(*) AS count FROM event_records").get())
      .toEqual({ count: 2 });
  });

  it("배치 중 삽입 실패 시 세션과 모든 이벤트를 원자적으로 되돌린다", () => {
    db.exec(`
      CREATE TRIGGER reject_page_view BEFORE INSERT ON event_records
      WHEN json_extract(NEW.payload_json, '$.event_type') = 'page_view'
      BEGIN
        SELECT RAISE(ABORT, 'rejected page view');
      END;
    `);

    expect(() => recordEvents(db, customerId, [{
      event_type: "page_view",
      page_type: "home",
    }], firstAt)).toThrow("rejected page view");
    expect(db.prepare("SELECT COUNT(*) AS count FROM event_sessions").get())
      .toEqual({ count: 0 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM event_records").get())
      .toEqual({ count: 0 });

    db.exec("DROP TRIGGER reject_page_view");
    db.exec("BEGIN IMMEDIATE");
    recordEvents(db, customerId, [{ event_type: "page_view", page_type: "home" }], firstAt);
    db.exec("ROLLBACK");
    expect(db.prepare("SELECT COUNT(*) AS count FROM event_sessions").get())
      .toEqual({ count: 0 });
    expect(db.prepare("SELECT COUNT(*) AS count FROM event_records").get())
      .toEqual({ count: 0 });
  });
});
