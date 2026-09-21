// @vitest-environment node

import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { listCatalogSnapshots } from "./catalog-snapshot.ts";
import { listProducts } from "./catalog.ts";
import { openDatabase } from "./database.ts";
import { getEventProductId } from "./event-ids.ts";
import { initializeDatabase } from "./initialize.ts";

describe("AI_ROI 상품 카탈로그 스냅샷", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(":memory:");
    initializeDatabase(db);
  });

  afterEach(() => db.close());

  it("모든 상품을 이벤트 ID와 같은 키, 단일 KST 시점, 실측 원가로 내보낸다", () => {
    const at = new Date("2026-09-20T01:02:03.004Z");
    const products = listProducts(db);
    const snapshots = listCatalogSnapshots(db, at);

    expect(snapshots).toHaveLength(products.length);
    expect(new Set(snapshots.map(({ product_id }) => product_id)).size).toBe(products.length);
    expect(new Set(snapshots.map(({ category }) => category)).size).toBe(5);
    for (const [index, product] of products.entries()) {
      expect(snapshots[index]).toEqual({
        snapshot_at: "2026-09-20T10:02:03.004+09:00",
        product_id: getEventProductId(db, product.id),
        category: product.category,
        selling_price: product.priceKrw,
        unit_cost: product.unitCostKrw,
      });
      expect(snapshots[index].unit_cost).toBeGreaterThanOrEqual(0);
    }
  });

  it("상품 원가가 바뀌면 새 시점 스냅샷만 변경한다", () => {
    const first = listCatalogSnapshots(db, new Date("2026-09-20T00:00:00.000Z"));
    const product = listProducts(db)[0];
    const changedCost = product.unitCostKrw! - 1;
    db.prepare("UPDATE products SET unit_cost_krw = ? WHERE id = ?").run(changedCost, product.id);

    const second = listCatalogSnapshots(db, new Date("2026-09-21T00:00:00.000Z"));

    expect(first[0].unit_cost).toBe(product.unitCostKrw);
    expect(second[0].unit_cost).toBe(changedCost);
    expect(first[0].product_id).toBe(second[0].product_id);
    expect(first[0].snapshot_at).not.toBe(second[0].snapshot_at);
  });
});
