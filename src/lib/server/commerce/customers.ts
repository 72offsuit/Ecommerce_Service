import type { DatabaseSync } from "node:sqlite";
import { allocateCustomerId } from "./customer-id.ts";
import type { Customer } from "./models.ts";
import { normalizeKstTimestamp } from "./timestamps.ts";

export type NewCustomer = Pick<Customer, "id" | "name"> & { signupDate: string };

const customerColumns = "id, name, customer_id AS customerId, signup_date AS signupDate";

function toCustomer(record: Customer): Customer {
  return { ...record };
}

export function listCustomers(db: DatabaseSync): Customer[] {
  return (db.prepare(`SELECT ${customerColumns} FROM users ORDER BY id`).all() as Customer[])
    .map(toCustomer);
}

export function getCustomerById(db: DatabaseSync, userId: string): Customer | null {
  const record = db.prepare(`SELECT ${customerColumns} FROM users WHERE id = ?`)
    .get(userId) as Customer | undefined;
  return record ? toCustomer(record) : null;
}

export function getCustomerByCustomerId(db: DatabaseSync, customerId: string): Customer | null {
  const record = db.prepare(`SELECT ${customerColumns} FROM users WHERE customer_id = ?`)
    .get(customerId) as Customer | undefined;
  return record ? toCustomer(record) : null;
}

export function createCustomer(db: DatabaseSync, input: NewCustomer): Customer {
  if (input.id.trim().length === 0 || input.name.trim().length === 0) {
    throw new Error("고객 ID와 이름이 필요합니다.");
  }
  const signupDate = normalizeKstTimestamp(input.signupDate);
  db.exec("SAVEPOINT create_customer");
  try {
    const customerId = allocateCustomerId(db);
    db.prepare(`
      INSERT INTO users (id, name, customer_id, signup_date) VALUES (?, ?, ?, ?)
    `).run(input.id, input.name, customerId, signupDate);
    db.exec("RELEASE create_customer");
    return { id: input.id, name: input.name, customerId, signupDate };
  } catch (error) {
    db.exec("ROLLBACK TO create_customer");
    db.exec("RELEASE create_customer");
    throw error;
  }
}
