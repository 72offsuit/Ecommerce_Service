"use client";

import { useState } from "react";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_CATEGORY_LABELS,
  type ProductCategory,
} from "@/lib/commerce/product-category";
import type { PurchaseProduct } from "@/lib/commerce/types";
import ProductShelf from "./ProductShelf";
import styles from "./catalog.module.css";

type CategoryFilter = "all" | ProductCategory;

export default function ProductListing({ products }: { products: PurchaseProduct[] }) {
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("all");
  const filteredProducts = selectedCategory === "all"
    ? products
    : products.filter((product) => product.category === selectedCategory);
  const selectedLabel = selectedCategory === "all"
    ? "전체"
    : PRODUCT_CATEGORY_LABELS[selectedCategory];

  return (
    <ProductShelf
      id="all-products"
      title="전체 상품"
      description={`${selectedLabel} 상품 ${filteredProducts.length}개, 필요한 상품을 한눈에 둘러보세요.`}
      products={filteredProducts}
      emptyMessage="선택한 카테고리에 표시할 상품이 없습니다."
      controls={(
        <fieldset className={styles.categoryFilter}>
          <legend>카테고리</legend>
          <div className={styles.categoryOptions}>
            {(["all", ...PRODUCT_CATEGORIES] as const).map((category) => {
              const label = category === "all" ? "전체" : PRODUCT_CATEGORY_LABELS[category];
              const selected = category === selectedCategory;
              return (
                <label key={category} className={styles.categoryOption}>
                  <input
                    type="radio"
                    name="product-category"
                    value={category}
                    checked={selected}
                    onChange={() => setSelectedCategory(category)}
                  />
                  <span aria-hidden="true">{selected ? "✓" : null}</span>
                  {label}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    />
  );
}
