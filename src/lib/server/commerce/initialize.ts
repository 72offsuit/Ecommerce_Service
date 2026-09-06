import type { DatabaseSync } from "node:sqlite";
import { schema } from "./schema.ts";
import { seedProducts, seedUsers } from "./seed-data.ts";

export function initializeDatabase(db: DatabaseSync): void {
  db.exec("BEGIN");

  try {
    db.exec(schema);

    const insertUser = db.prepare(`
      INSERT INTO users (id, name) VALUES (?, ?)
      ON CONFLICT (id) DO NOTHING
    `);
    for (const user of seedUsers) {
      insertUser.run(user.id, user.name);
    }

    const insertProduct = db.prepare(`
      INSERT INTO products (id, name, price_krw, image_url, source_id, source_url)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO NOTHING
    `);
    for (const product of seedProducts) {
      insertProduct.run(
        product.id,
        product.name,
        product.priceKrw,
        product.imageUrl,
        product.sourceId,
        product.sourceUrl,
      );
    }

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
