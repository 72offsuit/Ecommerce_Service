import type { PurchaseProduct } from "@/lib/commerce/types";
import type { ProductCategory } from "@/lib/commerce/product-category";

export function curateProducts(
  products: PurchaseProduct[],
  categories: readonly ProductCategory[],
  limit: number,
): PurchaseProduct[] {
  const selected = categories.flatMap((category) => {
    const product = products.find((item) => item.category === category);
    return product ? [product] : [];
  });
  const selectedIds = new Set(selected.map(({ id }) => id));
  return [...selected, ...products.filter(({ id }) => !selectedIds.has(id))].slice(0, limit);
}
