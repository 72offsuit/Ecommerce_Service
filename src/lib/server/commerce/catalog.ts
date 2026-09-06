import type { DatabaseSync } from "node:sqlite";
import type { Product, TestUser } from "./models.ts";

export function listProducts(db: DatabaseSync): Product[] {
  return db.prepare(`
    SELECT id, name, price_krw AS priceKrw, image_url AS imageUrl,
           source_id AS sourceId, source_url AS sourceUrl
    FROM products ORDER BY source_id
  `).all() as Product[];
}

export function listUsers(db: DatabaseSync): TestUser[] {
  const users = db.prepare("SELECT id, name FROM users ORDER BY id").all() as TestUser[];
  return users.map(({ id, name }) => ({ id, name }));
}
