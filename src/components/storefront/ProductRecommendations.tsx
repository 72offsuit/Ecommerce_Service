"use client";

import type { PurchaseProduct } from "@/lib/commerce/types";
import { formatWon } from "@/lib/commerce/format";
import { StoreLink } from "./Controls";
import ProductImage from "./ProductImage";
import { useStorefront } from "./StorefrontProvider";
import styles from "./ProductRecommendations.module.css";

export default function ProductRecommendations({ products }: { products: PurchaseProduct[] }) {
  const { pending, addItem } = useStorefront();

  return (
    <section id="today-picks" aria-labelledby="today-picks-title" className={styles.recommendations}>
      <header className={styles.heading}>
        <h2 id="today-picks-title">오늘의 추천</h2>
        <p>오늘 식탁에 더하고 싶은 재료</p>
      </header>
      {products.length === 0 ? <p>표시할 상품이 없습니다.</p> : (
        <div className={styles.list}>
          {products.map((product) => (
            <article key={product.id} aria-label={product.name} className={styles.item}>
              <StoreLink href={`/products/${product.id}`} disabled={pending} aria-label={`${product.name} 상세 보기`} className={styles.productLink}>
                <div className={styles.image}><ProductImage product={product} /></div>
                <div className={styles.info}>
                  <h3>{product.name}</h3>
                  <p>{formatWon(product.priceKrw)}</p>
                </div>
              </StoreLink>
              <button type="button" disabled={pending} aria-label={`${product.name} 담기`} className={styles.addButton} onClick={() => void addItem(product.id)}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 3h2l2 13h12l2-9H6" /><circle cx="9" cy="20" r="1" /><circle cx="18" cy="20" r="1" />
                </svg>
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
