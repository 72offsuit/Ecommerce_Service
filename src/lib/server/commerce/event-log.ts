import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { normalizeKstTimestamp } from "./timestamps.ts";

const inactivityMs = 30 * 60 * 1000;
const customerIdPattern = /^C\d{8}$/;

export type CommerceEventType =
  | "session_start"
  | "page_view"
  | "search"
  | "product_view"
  | "add_to_cart"
  | "remove_from_cart"
  | "checkout_start"
  | "purchase"
  | "coupon_exposed"
  | "coupon_clicked"
  | "coupon_use"
  | "return_visit"
  | "push_sent";

export type CommerceTreatmentId = "T0" | "T1" | "T2" | "T3" | "T4";

export type CommercePageType =
  | "home"
  | "list"
  | "search"
  | "detail"
  | "cart"
  | "checkout"
  | "complete"
  | "history";

export type CommerceEventPayload = {
  event_type: Exclude<CommerceEventType, "push_sent">;
  page_type?: CommercePageType;
  product_id?: string;
  category?: string;
  quantity?: number;
  unit_price?: number;
  order_id?: string;
  order_amount?: number;
  coupon_id?: string;
  campaign_id?: string;
  treatment_id?: CommerceTreatmentId;
};

export type CommerceSystemEventPayload = {
  event_type: "push_sent";
  campaign_id: string;
  treatment_id: "T4";
};

export type CommerceEventRecord = {
  event_id: string;
  customer_id: string;
  session_id?: string;
  timestamp: string;
  event_type: CommerceEventType;
  session_duration?: number;
  page_type?: CommercePageType;
  product_id?: string;
  category?: string;
  quantity?: number;
  unit_price?: number;
  order_id?: string;
  order_amount?: number;
  coupon_id?: string;
  campaign_id?: string;
  treatment_id?: CommerceTreatmentId;
};

type StoredEventRow = {
  ordinal: number;
  payload_json: string;
  timestamp_ms: number;
  session_id: string | null;
  closed_at_ms: number | null;
};

type SessionRow = {
  session_id: string;
  last_activity_ms: number;
  closed_at_ms: number | null;
};

function makeEventRecordsSessionOptional(db: DatabaseSync): void {
  const sessionColumn = (db.prepare("PRAGMA table_info(event_records)").all() as {
    name: string;
    notnull: number;
  }[]).find(({ name }) => name === "session_id");
  if (!sessionColumn || sessionColumn.notnull === 0) return;

  db.exec("SAVEPOINT migrate_event_records_session");
  try {
    db.exec(`
      DROP TRIGGER IF EXISTS event_records_no_update;
      DROP TRIGGER IF EXISTS event_records_no_delete;
      DROP INDEX IF EXISTS event_records_session_idx;
      ALTER TABLE event_records RENAME TO event_records_with_required_session;
      CREATE TABLE event_records (
        ordinal INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT NOT NULL UNIQUE,
        session_id TEXT REFERENCES event_sessions(session_id),
        timestamp_ms INTEGER NOT NULL,
        payload_json TEXT NOT NULL CHECK (json_valid(payload_json))
      );
      INSERT INTO event_records (
        ordinal, event_id, session_id, timestamp_ms, payload_json
      )
      SELECT ordinal, event_id, session_id, timestamp_ms, payload_json
      FROM event_records_with_required_session;
      DROP TABLE event_records_with_required_session;
    `);
    db.exec("RELEASE migrate_event_records_session");
  } catch (error) {
    db.exec("ROLLBACK TO migrate_event_records_session");
    db.exec("RELEASE migrate_event_records_session");
    throw error;
  }
}

export function initializeEventLog(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS event_sessions (
      session_id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      started_at_ms INTEGER NOT NULL,
      last_activity_ms INTEGER NOT NULL,
      closed_at_ms INTEGER,
      CHECK (last_activity_ms >= started_at_ms),
      CHECK (closed_at_ms IS NULL OR closed_at_ms >= last_activity_ms)
    );
    CREATE INDEX IF NOT EXISTS event_sessions_customer_started_idx
      ON event_sessions (customer_id, started_at_ms DESC);

    CREATE TABLE IF NOT EXISTS event_records (
      ordinal INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL UNIQUE,
      session_id TEXT REFERENCES event_sessions(session_id),
      timestamp_ms INTEGER NOT NULL,
      payload_json TEXT NOT NULL CHECK (json_valid(payload_json))
    );
  `);
  makeEventRecordsSessionOptional(db);
  db.exec(`
    CREATE INDEX IF NOT EXISTS event_records_session_idx
      ON event_records (session_id, ordinal);

    CREATE TRIGGER IF NOT EXISTS event_records_no_update
    BEFORE UPDATE ON event_records
    BEGIN
      SELECT RAISE(ABORT, 'event_records are append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS event_records_no_delete
    BEFORE DELETE ON event_records
    BEGIN
      SELECT RAISE(ABORT, 'event_records are append-only');
    END;
  `);
}

function closeExpiredSessions(db: DatabaseSync, nowMs: number): void {
  db.prepare(`
    UPDATE event_sessions
    SET closed_at_ms = last_activity_ms + ?
    WHERE closed_at_ms IS NULL AND last_activity_ms <= ?
  `).run(inactivityMs, nowMs - inactivityMs);
}

function eventRecord(
  customerId: string,
  sessionId: string,
  timestamp: string,
  payload: CommerceEventPayload,
): CommerceEventRecord {
  const record: CommerceEventRecord = {
    event_id: randomUUID(),
    customer_id: customerId,
    session_id: sessionId,
    timestamp,
    event_type: payload.event_type,
  };
  if (payload.page_type !== undefined) record.page_type = payload.page_type;
  if (payload.product_id !== undefined) record.product_id = payload.product_id;
  if (payload.category !== undefined) record.category = payload.category;
  if (payload.quantity !== undefined) record.quantity = payload.quantity;
  if (payload.unit_price !== undefined) record.unit_price = payload.unit_price;
  if (payload.order_id !== undefined) record.order_id = payload.order_id;
  if (payload.order_amount !== undefined) record.order_amount = payload.order_amount;
  if (payload.coupon_id !== undefined) record.coupon_id = payload.coupon_id;
  if (payload.campaign_id !== undefined) record.campaign_id = payload.campaign_id;
  if (payload.treatment_id !== undefined) record.treatment_id = payload.treatment_id;
  return record;
}

export function recordSystemEvent(
  db: DatabaseSync,
  customerId: string,
  payload: CommerceSystemEventPayload,
  now: Date = new Date(),
): string {
  if (!customerIdPattern.test(customerId)) {
    throw new Error("고객 ID는 C와 숫자 8자리여야 합니다.");
  }
  const allowedFields = new Set(["event_type", "campaign_id", "treatment_id"]);
  const unexpectedField = Object.keys(payload).find((field) => !allowedFields.has(field));
  if (unexpectedField) {
    throw new Error(`push_sent에 허용되지 않은 필드입니다: ${unexpectedField}`);
  }
  if (!/^CMP-\d{8}-\d{3}$/.test(payload.campaign_id)) {
    throw new Error("캠페인 ID 형식이 올바르지 않습니다.");
  }
  if (payload.treatment_id !== "T4") {
    throw new Error("push_sent 처치는 T4여야 합니다.");
  }

  const nowMs = now.getTime();
  const record: CommerceEventRecord = {
    event_id: randomUUID(),
    customer_id: customerId,
    timestamp: normalizeKstTimestamp(now.toISOString()),
    event_type: payload.event_type,
    campaign_id: payload.campaign_id,
    treatment_id: payload.treatment_id,
  };
  db.prepare(`
    INSERT INTO event_records (event_id, session_id, timestamp_ms, payload_json)
    VALUES (?, NULL, ?, ?)
  `).run(record.event_id, nowMs, JSON.stringify(record));
  return record.event_id;
}

function sessionHasPurchase(db: DatabaseSync, sessionId: string): boolean {
  return db.prepare(`
    SELECT 1 FROM event_records
    WHERE session_id = ? AND json_extract(payload_json, '$.event_type') = 'purchase'
    LIMIT 1
  `).get(sessionId) !== undefined;
}

export function recordEvents(
  db: DatabaseSync,
  customerId: string,
  events: CommerceEventPayload[],
  now: Date = new Date(),
): string {
  if (!customerIdPattern.test(customerId)) {
    throw new Error("고객 ID는 C와 숫자 8자리여야 합니다.");
  }
  const nowMs = now.getTime();
  const timestamp = normalizeKstTimestamp(now.toISOString());
  const pageType = events.find((event) => event.page_type !== undefined)?.page_type ?? "home";

  db.exec("SAVEPOINT record_events");
  try {
    closeExpiredSessions(db, nowMs);
    const previous = db.prepare(`
      SELECT session_id, last_activity_ms, closed_at_ms
      FROM event_sessions
      WHERE customer_id = ?
      ORDER BY started_at_ms DESC
      LIMIT 1
    `).get(customerId) as SessionRow | undefined;

    const newSession = !previous || previous.closed_at_ms !== null;
    const sessionId = newSession ? `S-${customerId}-${nowMs}` : previous.session_id;
    if (newSession) {
      db.prepare(`
        INSERT INTO event_sessions (session_id, customer_id, started_at_ms, last_activity_ms)
        VALUES (?, ?, ?, ?)
      `).run(sessionId, customerId, nowMs, nowMs);
    } else {
      if (nowMs < previous.last_activity_ms) {
        throw new Error("이벤트 시간이 마지막 세션 활동보다 빠릅니다.");
      }
      db.prepare("UPDATE event_sessions SET last_activity_ms = ? WHERE session_id = ?")
        .run(nowMs, sessionId);
    }

    // 세션은 session_start · return_visit 중 하나로 연다. 마지막 구매 뒤 첫 세션만 return_visit 이고,
    // 그 세션에는 session_start 를 남기지 않는다(AI_ROI #256 B안 · docs/measurement_contract.md §1 ·
    // data_spec §3.4 ④). 세션은 고객마다 차례로만 열리므로, 직전 세션에 구매가 있으면 그 구매 뒤로
    // 시작한 세션이 아직 없다는 뜻이다.
    const batch: CommerceEventPayload[] = [];
    if (newSession) {
      const afterPurchase = previous !== undefined && sessionHasPurchase(db, previous.session_id);
      batch.push({ event_type: afterPurchase ? "return_visit" : "session_start", page_type: pageType });
    }
    batch.push(...events);

    const insert = db.prepare(`
      INSERT INTO event_records (event_id, session_id, timestamp_ms, payload_json)
      VALUES (?, ?, ?, ?)
    `);
    for (const payload of batch) {
      const record = eventRecord(customerId, sessionId, timestamp, payload);
      insert.run(record.event_id, sessionId, nowMs, JSON.stringify(record));
    }

    db.exec("RELEASE record_events");
    return sessionId;
  } catch (error) {
    db.exec("ROLLBACK TO record_events");
    db.exec("RELEASE record_events");
    throw error;
  }
}

export function listEventRecords(db: DatabaseSync, now: Date = new Date()): CommerceEventRecord[] {
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) throw new Error("올바른 조회 시간이 필요합니다.");

  db.exec("SAVEPOINT list_event_records");
  try {
    closeExpiredSessions(db, nowMs);
    const rows = db.prepare(`
      SELECT r.ordinal, r.payload_json, r.timestamp_ms, r.session_id, s.closed_at_ms
      FROM event_records AS r
      LEFT JOIN event_sessions AS s ON s.session_id = r.session_id
      ORDER BY r.ordinal
    `).all() as StoredEventRow[];
    const boundaries = new Map<string, { firstMs: number; lastMs: number; lastIndex: number; closed: boolean }>();
    for (const [index, row] of rows.entries()) {
      if (row.session_id === null) continue;
      const boundary = boundaries.get(row.session_id);
      if (boundary) {
        boundary.lastMs = row.timestamp_ms;
        boundary.lastIndex = index;
      } else {
        boundaries.set(row.session_id, {
          firstMs: row.timestamp_ms,
          lastMs: row.timestamp_ms,
          lastIndex: index,
          closed: row.closed_at_ms !== null,
        });
      }
    }

    const records = rows.map((row) => JSON.parse(row.payload_json) as CommerceEventRecord);
    for (const boundary of boundaries.values()) {
      if (boundary.closed && records[boundary.lastIndex].event_type !== "coupon_exposed") {
        records[boundary.lastIndex].session_duration =
          Math.floor((boundary.lastMs - boundary.firstMs) / 1000);
      }
    }
    db.exec("RELEASE list_event_records");
    return records;
  } catch (error) {
    db.exec("ROLLBACK TO list_event_records");
    db.exec("RELEASE list_event_records");
    throw error;
  }
}
