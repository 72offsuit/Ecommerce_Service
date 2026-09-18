import type { DatabaseSync } from "node:sqlite";

export const CUSTOMER_ID_CHECK = "length(customer_id) = 9 AND substr(customer_id, 1, 1) = 'C' AND substr(customer_id, 2) NOT GLOB '*[^0-9]*'";

export function allocateCustomerId(db: DatabaseSync): string {
  const record = db.prepare(`
    UPDATE customer_id_sequence SET last_value = last_value + 1
    WHERE singleton = 1 AND last_value < 99999999
    RETURNING last_value AS value
  `).get() as { value: number } | undefined;
  if (!record) {
    throw new Error("발급할 수 있는 고객 ID가 없습니다.");
  }
  return `C${String(record.value).padStart(8, "0")}`;
}
