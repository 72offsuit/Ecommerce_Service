"use client";

import type { PurchaseProduct } from "@/lib/commerce/types";
import { formatWon } from "@/lib/commerce/format";
import { ActionButton, StoreLink } from "./Controls";
import ProductImage from "./ProductImage";
import { useStorefront } from "./StorefrontProvider";
import useLocalAction from "./useLocalAction";
import styles from "./ProductCard.module.css";

export default function ProductCard({ product, addItemPageType }: { product: PurchaseProduct; addItemPageType?: "list" }) {
  const { interactionLocked, addItem } = useStorefront();
  const { isPending, runAction } = useLocalAction(interactionLocked);

  return (
    <article className={styles.product} aria-label={product.name}>
      <StoreLink href={`/products/${product.id}`} locked={interactionLocked} aria-label={`${product.name} 상세 보기`} className={styles.productLink}>
        <div className={styles.imageFrame}><ProductImage product={product} /></div>
        <div className={styles.info}>
          <h3 className={styles.productName}>{product.name}</h3>
          <p className={`${styles.price} text-price`}>{formatWon(product.priceKrw)}</p>
        </div>
      </StoreLink>
      <ActionButton
        variant="secondary"
        locked={interactionLocked}
        aria-busy={isPending || undefined}
        aria-label={`${product.name} 담기`}
        onClick={() => runAction(() => addItemPageType === "list" ? addItem(product.id, 1, "list") : addItem(product.id))}
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 3h2l2 13h12l2-9H6" />
          <circle cx="9" cy="20" r="1" />
          <circle cx="18" cy="20" r="1" />
        </svg>
        담기
      </ActionButton>
    </article>
  );
}
