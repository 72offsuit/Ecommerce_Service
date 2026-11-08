// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "./database.ts";
import {
  initializeEventLog,
  listEventRecords,
  recordEvents,
  recordSystemEvent,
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

  it("30분 미만 활동은 같은 세션으로 묶고 경계 시점에 종료한 뒤 새 세션을 연다", () => {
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
        "session_start", "page_view",
      ]);
    expect(records[2].session_duration).toBe(29 * 60);
    expect(records[3].page_type).toBe("history");
    expect(records[4].page_type).toBe("history");
    expect(records.slice(3).every((record) => record.session_duration === undefined)).toBe(true);
    expect(db.prepare("SELECT closed_at_ms FROM event_sessions WHERE session_id = ?")
      .get(first)).toEqual({ closed_at_ms: returnAt.getTime() });
  });

  it("마지막 구매 뒤 첫 세션만 session_start 대신 return_visit 으로 연다", () => {
    // AI_ROI #256 B안 — 그 세션에는 session_start 가 없고, 그다음 세션은 다시 session_start 로 연다.
    const purchaseSession = recordEvents(db, customerId, [{
      event_type: "purchase",
      page_type: "complete",
      order_id: "O20260920-000001",
      order_amount: 43000,
    }], firstAt);
    const returnAt = new Date(firstAt.getTime() + 30 * 60_000);
    const returnSession = recordEvents(db, customerId, [{ event_type: "page_view", page_type: "home" }], returnAt);
    const laterAt = new Date(returnAt.getTime() + 30 * 60_000);
    const laterSession = recordEvents(db, customerId, [{ event_type: "page_view", page_type: "home" }], laterAt);

    const records = listEventRecords(db, laterAt);
    const opener = (sessionId: string) => records.filter((record) => record.session_id === sessionId)
      .map(({ event_type }) => event_type);
    expect(opener(purchaseSession)).toEqual(["session_start", "purchase"]);
    expect(opener(returnSession)).toEqual(["return_visit", "page_view"]);
    expect(opener(laterSession)).toEqual(["session_start", "page_view"]);
    expect(records.find((record) => record.session_id === returnSession)?.page_type).toBe("home");
  });

  it("구매가 없는 세션 뒤에는 구매 이력이 있어도 session_start 로 연다", () => {
    recordEvents(db, customerId, [{
      event_type: "purchase",
      page_type: "complete",
      order_id: "O20260920-000002",
      order_amount: 52000,
    }], firstAt);
    const secondAt = new Date(firstAt.getTime() + 30 * 60_000);
    recordEvents(db, customerId, [{ event_type: "search", page_type: "search" }], secondAt);
    const thirdAt = new Date(secondAt.getTime() + 30 * 60_000);
    const third = recordEvents(db, customerId, [{ event_type: "page_view", page_type: "home" }], thirdAt);

    const records = listEventRecords(db, thirdAt);
    const openers = records.filter((record) => record.event_type === "session_start"
      || record.event_type === "return_visit").map(({ event_type }) => event_type);
    expect(openers).toEqual(["session_start", "return_visit", "session_start"]);
    expect(records.filter((record) => record.session_id === third).map(({ event_type }) => event_type))
      .toEqual(["session_start", "page_view"]);
    // 세션마다 시작 이벤트는 정확히 하나다.
    const perSession = new Map<string, number>();
    for (const record of records) {
      if (record.event_type !== "session_start" && record.event_type !== "return_visit") continue;
      perSession.set(record.session_id!, (perSession.get(record.session_id!) ?? 0) + 1);
    }
    expect([...perSession.values()]).toEqual([1, 1, 1]);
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

  it("세션 없이 push_sent를 기록하고 기존 세션 수명에 영향을 주지 않는다", () => {
    const sessionId = recordEvents(db, customerId, [{
      event_type: "page_view",
      page_type: "home",
    }], firstAt);
    const pushAt = new Date(firstAt.getTime() + 31 * 60_000);
    const eventId = recordSystemEvent(db, customerId, {
      event_type: "push_sent",
      campaign_id: "CMP-20260920-001",
      treatment_id: "T4",
    }, pushAt);
    const records = listEventRecords(db, pushAt);
    const push = records.at(-1);

    expect(eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(push).toEqual({
      event_id: eventId,
      customer_id: customerId,
      timestamp: "2026-09-20T10:33:03.004+09:00",
      event_type: "push_sent",
      campaign_id: "CMP-20260920-001",
      treatment_id: "T4",
    });
    expect(db.prepare("SELECT session_id FROM event_records WHERE event_id = ?")
      .get(eventId)).toEqual({ session_id: null });
    expect(db.prepare("SELECT COUNT(*) AS count FROM event_sessions").get())
      .toEqual({ count: 1 });
    expect(records[1].session_id).toBe(sessionId);
    expect(records[1].session_duration).toBe(0);
  });

  it("push_sent의 허용 필드와 식별자 계약을 강제한다", () => {
    expect(() => recordSystemEvent(db, customerId, {
      event_type: "push_sent",
      campaign_id: "campaign-1",
      treatment_id: "T4",
    }, firstAt)).toThrow("캠페인 ID 형식");
    expect(() => recordSystemEvent(db, customerId, {
      event_type: "push_sent",
      campaign_id: "CMP-20260920-001",
      treatment_id: "T4",
      session_id: "S-C00000001-1789866123004",
    } as never, firstAt)).toThrow("허용되지 않은 필드");
    expect(db.prepare("SELECT COUNT(*) AS count FROM event_records").get())
      .toEqual({ count: 0 });
  });

  it("기존 필수 session_id 테이블을 기록 손실 없이 멱등 마이그레이션한다", () => {
    recordEvents(db, customerId, [{ event_type: "page_view", page_type: "home" }], firstAt);
    db.exec(`
      DROP TRIGGER event_records_no_update;
      DROP TRIGGER event_records_no_delete;
      DROP INDEX event_records_session_idx;
      ALTER TABLE event_records RENAME TO event_records_optional_session;
      CREATE TABLE event_records (
        ordinal INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT NOT NULL UNIQUE,
        session_id TEXT NOT NULL REFERENCES event_sessions(session_id),
        timestamp_ms INTEGER NOT NULL,
        payload_json TEXT NOT NULL CHECK (json_valid(payload_json))
      );
      INSERT INTO event_records
      SELECT * FROM event_records_optional_session;
      DROP TABLE event_records_optional_session;
    `);

    initializeEventLog(db);
    initializeEventLog(db);
    const sessionColumn = (db.prepare("PRAGMA table_info(event_records)").all() as {
      name: string;
      notnull: number;
    }[]).find(({ name }) => name === "session_id");
    expect(sessionColumn?.notnull).toBe(0);
    expect(listEventRecords(db, firstAt)).toHaveLength(2);
    expect(() => recordSystemEvent(db, customerId, {
      event_type: "push_sent",
      campaign_id: "CMP-20260920-001",
      treatment_id: "T4",
    }, firstAt)).not.toThrow();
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
