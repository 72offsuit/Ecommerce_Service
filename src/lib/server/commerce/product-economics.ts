import type { ProductCategory } from "../../commerce/product-category.ts";

export const PRODUCT_CATEGORY_ECONOMICS: Record<
  ProductCategory,
  { costRate: number; purchaseWeight: number }
> = {
  fresh_food: { costRate: 0.78, purchaseWeight: 0.32 },
  meal_solution: { costRate: 0.7, purchaseWeight: 0.24 },
  dairy: { costRate: 0.75, purchaseWeight: 0.18 },
  beverage: { costRate: 0.68, purchaseWeight: 0.14 },
  household: { costRate: 0.72, purchaseWeight: 0.12 },
};

export function calculateUnitCost(priceKrw: number, category: ProductCategory): number {
  return Math.round(priceKrw * PRODUCT_CATEGORY_ECONOMICS[category].costRate);
}

export function calculateGrossMargin(priceKrw: number, unitCostKrw: number): number | null {
  return priceKrw === 0 ? null : (priceKrw - unitCostKrw) / priceKrw;
}
