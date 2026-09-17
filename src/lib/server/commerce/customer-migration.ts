import type { DatabaseSync } from "node:sqlite";
import { allocateCustomerId, CUSTOMER_ID_CHECK } from "./customer-id.ts";
import { createCustomer, getCustomerById } from "./customers.ts";
import { seedUsers } from "./seed-data.ts";
import { normalizeKstTimestamp } from "./timestamps.ts";

export function initializeCustomers(db: DatabaseSync): void {
  const columns = new Set(
    (db.prepare("PRAGMA table_info(users)").all() as { name: string }[])
      .map(({ name }) => name),
  );
  if (!columns.has("customer_id")) {
    db.exec(`ALTER TABLE users ADD COLUMN customer_id TEXT CHECK (${CUSTOMER_ID_CHECK})`);
  }
  if (!columns.has("signup_date")) {
    db.exec("ALTER TABLE users ADD COLUMN signup_date TEXT");
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_by_customer_id ON users(customer_id);
    INSERT INTO customer_id_sequence (singleton, last_value)
    VALUES (1, 0) ON CONFLICT (singleton) DO NOTHING;
    UPDATE customer_id_sequence SET last_value = MAX(last_value, (
      SELECT COALESCE(MAX(CAST(substr(customer_id, 2) AS INTEGER)), 0) FROM users
    )) WHERE singleton = 1;
  `);
  const unmapped = db.prepare("SELECT id FROM users WHERE customer_id IS NULL ORDER BY id")
    .all() as { id: string }[];
  const assignId = db.prepare("UPDATE users SET customer_id = ? WHERE id = ?");
  for (const user of unmapped) {
    assignId.run(allocateCustomerId(db), user.id);
  }

  for (const seed of seedUsers) {
    const existing = getCustomerById(db, seed.id);
    if (!existing) {
      createCustomer(db, seed);
      continue;
    }
    if (existing.signupDate !== null) continue;
    const orders = db.prepare("SELECT created_at AS createdAt FROM orders WHERE user_id = ?")
      .all(seed.id) as { createdAt: string }[];
    const signupDate = normalizeKstTimestamp(seed.signupDate);
    const precedesOrders = orders.every(({ createdAt }) => {
      try {
        return Date.parse(signupDate) <= Date.parse(normalizeKstTimestamp(createdAt));
      } catch {
        return false;
      }
    });
    if (precedesOrders) {
      db.prepare("UPDATE users SET signup_date = ? WHERE id = ? AND signup_date IS NULL")
        .run(signupDate, seed.id);
    }
  }
}
