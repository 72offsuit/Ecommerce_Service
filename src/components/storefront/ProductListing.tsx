"use client";

import { useState, type FormEvent } from "react";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_CATEGORY_LABELS,
  type ProductCategory,
} from "@/lib/commerce/product-category";
import type { PurchaseProduct } from "@/lib/commerce/types";
import ProductShelf from "./ProductShelf";
import { useStorefront } from "./StorefrontProvider";
import styles from "./catalog.module.css";

type CategoryFilter = "all" | ProductCategory;

export default function ProductListing({ products, onSearch }: { products: PurchaseProduct[]; onSearch?: () => void }) {
  const { interactionLocked } = useStorefront();
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const normalizedQuery = submittedQuery.toLocaleLowerCase();
  const filteredProducts = products.filter((product) =>
    (selectedCategory === "all" || product.category === selectedCategory)
    && product.name.toLocaleLowerCase().includes(normalizedQuery),
  );

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (interactionLocked) return;
    const query = searchQuery.trim();
    setSubmittedQuery(query);
    if (query) void Promise.resolve(onSearch?.()).catch(() => {});
  }

  const selectedLabel = selectedCategory === "all"
    ? "전체"
    : PRODUCT_CATEGORY_LABELS[selectedCategory];

  return (
    <ProductShelf
      id="all-products"
      title="전체 상품"
      headingLevel={1}
      addItemPageType="list"
      description={`${selectedLabel} 상품 ${filteredProducts.length}개, 필요한 상품을 한눈에 둘러보세요.`}
      products={filteredProducts}
      emptyMessage={normalizedQuery ? "검색 결과가 없습니다." : "선택한 카테고리에 표시할 상품이 없습니다."}
      controls={(
        <div>
          <form className={styles.searchForm} role="search" onSubmit={handleSearch}>
            <label htmlFor="product-search">상품 검색</label>
            <div className={styles.searchControls}>
              <input
                id="product-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="상품 이름을 입력하세요"
                className={styles.searchInput}
              />
              <button type="submit" className={styles.searchButton} aria-disabled={interactionLocked || undefined} onClick={interactionLocked ? (event) => event.preventDefault() : undefined}>검색</button>
            </div>
          </form>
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
        </div>
      )}
    />
  );
}
