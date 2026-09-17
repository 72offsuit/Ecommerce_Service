import type { DatabaseSync } from "node:sqlite";
import { getCustomerById } from "./customers.ts";
import { CommerceError } from "./errors.ts";
import { normalizeKstTimestamp } from "./timestamps.ts";

export type CustomerLifecycle = {
  customerId: string;
  signupDate: string | null;
  firstPurchaseAt: string | null;
  firstRepurchaseAt: string | null;
  lastPurchaseAt: string | null;
  orderCount: number;
};

export function getCustomerLifecycle(db: DatabaseSync, userId: string): CustomerLifecycle {
  const customer = getCustomerById(db, userId);
  if (!customer) {
    throw new CommerceError("고객을 찾을 수 없습니다.");
  }

  const orders = db.prepare("SELECT created_at AS createdAt FROM orders WHERE user_id = ?")
    .all(userId) as { createdAt: string }[];
  const purchaseDates = orders.map(({ createdAt }) => normalizeKstTimestamp(createdAt)).sort();

  return {
    customerId: customer.customerId,
    signupDate: customer.signupDate === null ? null : normalizeKstTimestamp(customer.signupDate),
    firstPurchaseAt: purchaseDates[0] ?? null,
    firstRepurchaseAt: purchaseDates[1] ?? null,
    lastPurchaseAt: purchaseDates.at(-1) ?? null,
    orderCount: purchaseDates.length,
  };
}
