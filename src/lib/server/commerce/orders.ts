import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { NewOrder, Order, OrderItem } from "./models.ts";

type OrderRecord = Omit<Order, "items">;

const orderColumns = "id, user_id AS userId, created_at AS createdAt, total_krw AS totalKrw";

function getOrderItems(db: DatabaseSync, orderId: string): OrderItem[] {
  return db.prepare(`
    SELECT product_id AS productId, name, unit_price_krw AS unitPriceKrw, quantity
    FROM order_items WHERE order_id = ? ORDER BY product_id
  `).all(orderId) as OrderItem[];
}

export function getOrder(
  db: DatabaseSync,
  userId: string,
  orderId: string,
): Order | null {
  const record = db.prepare(`
    SELECT ${orderColumns} FROM orders WHERE user_id = ? AND id = ?
  `).get(userId, orderId) as OrderRecord | undefined;

  return record ? { ...record, items: getOrderItems(db, record.id) } : null;
}

export function listOrders(db: DatabaseSync, userId: string): Order[] {
  const records = db.prepare(`
    SELECT ${orderColumns} FROM orders
    WHERE user_id = ? ORDER BY created_at DESC, id
  `).all(userId) as OrderRecord[];

  return records.map((record) => ({
    ...record,
    items: getOrderItems(db, record.id),
  }));
}

export function saveOrder(db: DatabaseSync, input: NewOrder): Order {
  if (input.items.length === 0) {
    throw new Error("주문 항목이 필요합니다.");
  }

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  db.exec("SAVEPOINT save_order");

  try {
    db.prepare(`
      INSERT INTO orders (id, user_id, created_at, total_krw) VALUES (?, ?, ?, ?)
    `).run(id, input.userId, createdAt, input.totalKrw);

    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, name, unit_price_krw, quantity)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const item of input.items) {
      insertItem.run(id, item.productId, item.name, item.unitPriceKrw, item.quantity);
    }

    const order = getOrder(db, input.userId, id)!;
    db.exec("RELEASE save_order");
    return order;
  } catch (error) {
    db.exec("ROLLBACK TO save_order");
    db.exec("RELEASE save_order");
    throw error;
  }
}
