import type { DatabaseSync } from "node:sqlite";
import type { CartItem } from "./models.ts";

export function getCart(db: DatabaseSync, userId: string): CartItem[] {
  return db.prepare(`
    SELECT user_id AS userId, product_id AS productId, quantity
    FROM cart_items WHERE user_id = ? ORDER BY product_id
  `).all(userId) as CartItem[];
}

export function saveCartItem(
  db: DatabaseSync,
  userId: string,
  productId: string,
  quantity: number,
): void {
  db.prepare(`
    INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)
    ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = excluded.quantity
  `).run(userId, productId, quantity);
}

export function removeCartItem(
  db: DatabaseSync,
  userId: string,
  productId: string,
): void {
  db.prepare("DELETE FROM cart_items WHERE user_id = ? AND product_id = ?")
    .run(userId, productId);
}
