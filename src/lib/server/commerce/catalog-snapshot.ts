import type { DatabaseSync } from "node:sqlite";
import type { ProductCategory } from "../../commerce/product-category.ts";
import { listProducts } from "./catalog.ts";
import { getEventProductId } from "./event-ids.ts";
import { normalizeKstTimestamp } from "./timestamps.ts";

export type CatalogSnapshot = {
  snapshot_at: string;
  product_id: string;
  category: ProductCategory;
  selling_price: number;
  unit_cost: number;
};

export function listCatalogSnapshots(db: DatabaseSync, now: Date = new Date()): CatalogSnapshot[] {
  const snapshotAt = normalizeKstTimestamp(now.toISOString());
  return listProducts(db).map((product) => {
    if (product.category === null || product.unitCostKrw === null) {
      throw new Error(`상품 ${product.id}의 카테고리 또는 원가가 없습니다.`);
    }
    return {
      snapshot_at: snapshotAt,
      product_id: getEventProductId(db, product.id),
      category: product.category,
      selling_price: product.priceKrw,
      unit_cost: product.unitCostKrw,
    };
  });
}
