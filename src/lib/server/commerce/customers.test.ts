// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCustomer, getCustomerByCustomerId, getCustomerById, listCustomers } from "./customers";
import { openDatabase } from "./database";
import { initializeDatabase } from "./initialize";
import { seedUsers } from "./seed-data";

describe("고객 저장과 마이그레이션", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(":memory:");
  });

  afterEach(() => db.close());

  it("시드 고객에 유일한 고객 ID와 서로 다른 KST 가입 코호트를 제공한다", () => {
    initializeDatabase(db);
    const customers = listCustomers(db);
    expect(customers).toHaveLength(seedUsers.length);
    expect(new Set(customers.map(({ customerId }) => customerId)).size).toBe(customers.length);
    expect(new Set(customers.map(({ signupDate }) => signupDate?.slice(0, 7))).size)
      .toBe(seedUsers.length);
    for (const customer of customers) {
      expect(customer.customerId).toMatch(/^C\d{8}$/);
      expect(customer.signupDate).toMatch(/\.\d{3}\+09:00$/);
      expect(getCustomerByCustomerId(db, customer.customerId)).toEqual(customer);
      expect(Object.getPrototypeOf(customer)).toBe(Object.prototype);
    }
    expect(getCustomerById(db, "unknown")).toBeNull();
    expect(getCustomerByCustomerId(db, "C99999999")).toBeNull();
  });

  it("고객 수 증가와 재초기화에도 기존 매핑과 수정한 가입일을 보존한다", () => {
    initializeDatabase(db);
    db.prepare("UPDATE users SET name = ?, signup_date = ? WHERE id = ?")
      .run("기존 이름", "2025-12-01T00:00:00.000+09:00", seedUsers[0].id);
    const existing = listCustomers(db);
    for (let index = 0; index < 12; index += 1) {
      createCustomer(db, {
        id: `customer-${index}`, name: `고객 ${index}`, signupDate: "2026-08-31T15:30:00Z",
      });
    }
    initializeDatabase(db);
    initializeDatabase(db);
    expect(listCustomers(db)).toHaveLength(seedUsers.length + 12);
    for (const customer of existing) expect(getCustomerById(db, customer.id)).toEqual(customer);
    expect(getCustomerById(db, "customer-11")?.signupDate).toBe("2026-09-01T00:30:00.000+09:00");
    expect(new Set(listCustomers(db).map(({ customerId }) => customerId)).size)
      .toBe(seedUsers.length + 12);
  });

  it("삭제된 고객의 발급 번호를 새 고객에게 재사용하지 않는다", () => {
    initializeDatabase(db);
    const input = { id: "additional", name: "추가 고객", signupDate: "2026-08-01T00:00:00+09:00" };
    const removed = createCustomer(db, input);
    db.prepare("DELETE FROM users WHERE id = ?").run(removed.id);
    initializeDatabase(db);
    const next = createCustomer(db, { ...input, id: "next" });
    expect(Number(next.customerId.slice(1))).toBeGreaterThan(Number(removed.customerId.slice(1)));
  });

  it("중복 내부 ID가 실패하면 발급 번호와 기존 고객을 롤백한다", () => {
    initializeDatabase(db);
    const before = listCustomers(db);
    const sequence = db.prepare("SELECT last_value FROM customer_id_sequence").get();
    expect(() => createCustomer(db, { ...seedUsers[0], name: "덮어쓰기" })).toThrow();
    expect(listCustomers(db)).toEqual(before);
    expect(db.prepare("SELECT last_value FROM customer_id_sequence").get()).toEqual(sequence);
  });

  it("ID 중복·형식 오류를 DB에서 거부하고 발급 범위 소진 시 고객을 만들지 않는다", () => {
    initializeDatabase(db);
    const customer = listCustomers(db)[0];
    const insert = db.prepare("INSERT INTO users (id, name, customer_id) VALUES (?, '고객', ?)");
    for (const id of [customer.customerId, "C1", "Cabcdefgh", "D00000001", "C000000001"]) {
      expect(() => insert.run("invalid", id)).toThrow();
    }
    db.prepare("UPDATE customer_id_sequence SET last_value = 99999999").run();
    expect(() => createCustomer(db, { ...seedUsers[0], id: "overflow" })).toThrow("발급할 수 있는 고객 ID");
    expect(getCustomerById(db, "overflow")).toBeNull();
  });

  it.each([
    { id: "", name: "이름", signupDate: "2026-09-01T00:00:00Z" },
    { id: "new", name: " ", signupDate: "2026-09-01T00:00:00Z" },
    { id: "new", name: "이름", signupDate: "2026-09-01T00:00:00" },
    { id: "new", name: "이름", signupDate: "2026-02-30T00:00:00+09:00" },
  ])("유효하지 않은 고객 입력을 저장하지 않는다: %j", (input) => {
    initializeDatabase(db);
    expect(() => createCustomer(db, input)).toThrow();
    expect(listCustomers(db)).toHaveLength(seedUsers.length);
  });

  function createLegacyDatabase() {
    db.exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
      CREATE TABLE orders (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL, total_krw INTEGER NOT NULL
      ) STRICT;
      INSERT INTO users VALUES ('legacy-user', '이름 보존'), ('test-user-1', '시드 이름 보존');
      INSERT INTO orders VALUES ('old-order', 'legacy-user', '2025-10-01T00:00:00Z', 5000);
    `);
  }

  it("구형 DB의 미상 가입일과 주문을 보존하면서 알려진 시드만 보완한다", () => {
    createLegacyDatabase();
    initializeDatabase(db);
    const legacy = getCustomerById(db, "legacy-user")!;
    expect(legacy).toMatchObject({ name: "이름 보존", signupDate: null });
    expect(legacy.customerId).toMatch(/^C\d{8}$/);
    expect(getCustomerById(db, "test-user-1")).toMatchObject({
      name: "시드 이름 보존", signupDate: seedUsers[0].signupDate,
    });
    initializeDatabase(db);
    expect(getCustomerById(db, "legacy-user")).toEqual(legacy);
    expect(db.prepare("SELECT user_id, created_at, total_krw FROM orders WHERE id = 'old-order'").get())
      .toEqual({ user_id: "legacy-user", created_at: "2025-10-01T00:00:00Z", total_krw: 5000 });
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  });

  it.each(["2025-12-31T14:59:59Z", "unknown-time"])(
    "시드 가입일과 기존 주문의 시간 정합성을 확인할 수 없으면 결손으로 보존한다: %s",
    (createdAt) => {
      createLegacyDatabase();
      db.prepare("INSERT INTO orders VALUES ('seed-order', 'test-user-1', ?, 1000)").run(createdAt);
      initializeDatabase(db);
      expect(getCustomerById(db, "test-user-1")?.signupDate).toBeNull();
      expect(db.prepare("SELECT created_at FROM orders WHERE id = 'seed-order'").get())
        .toEqual({ created_at: createdAt });
    },
  );

  it("마이그레이션 도중 실패하면 고객 컬럼과 매핑을 모두 롤백한다", () => {
    createLegacyDatabase();
    db.exec(`CREATE TRIGGER reject_customer_update BEFORE UPDATE ON users
      BEGIN SELECT RAISE(ABORT, 'migration-failed'); END;`);
    expect(() => initializeDatabase(db)).toThrow("migration-failed");
    expect(db.prepare("PRAGMA table_info(users)").all().map((row) => row.name)).toEqual(["id", "name"]);
    expect(db.prepare("SELECT name FROM users WHERE id = 'legacy-user'").get())
      .toEqual({ name: "이름 보존" });
    db.exec("DROP TRIGGER reject_customer_update");
    initializeDatabase(db);
    expect(getCustomerById(db, "legacy-user")?.customerId).toMatch(/^C\d{8}$/);
  });
});
