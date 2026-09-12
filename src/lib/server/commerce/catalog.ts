import type { DatabaseSync } from "node:sqlite";
import type { Product, TestUser } from "./models.ts";

const productColumns = `
  id, name, price_krw AS priceKrw, image_url AS imageUrl,
  source_id AS sourceId, source_url AS sourceUrl, category,
  unit_cost_krw AS unitCostKrw, active_status AS activeStatus
`;

function toProduct(row: Omit<Product, "activeStatus"> & { activeStatus: number }): Product {
  return { ...row, activeStatus: row.activeStatus === 1 };
}

export function listProducts(db: DatabaseSync): Product[] {
  const rows = db.prepare(`SELECT ${productColumns} FROM products ORDER BY source_id`)
    .all() as (Omit<Product, "activeStatus"> & { activeStatus: number })[];
  return rows.map(toProduct);
}

export function listActiveProducts(db: DatabaseSync): Product[] {
  const rows = db.prepare(`
    SELECT ${productColumns}
    FROM products
    WHERE active_status = 1 AND category IS NOT NULL AND unit_cost_krw IS NOT NULL
    ORDER BY source_id
  `).all() as (Omit<Product, "activeStatus"> & { activeStatus: number })[];
  return rows.map(toProduct);
}

export function getProductById(db: DatabaseSync, productId: string): Product | null {
  const row = db.prepare(`SELECT ${productColumns} FROM products WHERE id = ?`).get(productId) as
    | (Omit<Product, "activeStatus"> & { activeStatus: number })
    | undefined;
  return row ? toProduct(row) : null;
}

export function listUsers(db: DatabaseSync): TestUser[] {
  const users = db.prepare("SELECT id, name FROM users ORDER BY id").all() as TestUser[];
  return users.map(({ id, name }) => ({ id, name }));
}
