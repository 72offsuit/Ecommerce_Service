"use client";

import { useState } from "react";
import type { PurchaseProduct } from "@/lib/commerce/types";
import { formatWon } from "@/lib/commerce/format";
import { MIN_ITEM_QUANTITY } from "@/lib/server/commerce/quantity";
import { ActionButton, StoreLink } from "./Controls";
import ProductImage from "./ProductImage";
import QuantityControl from "./QuantityControl";
import { useStorefront } from "./StorefrontProvider";
import useLocalAction from "./useLocalAction";
import styles from "./catalog.module.css";

export default function ProductDetail({ product }: { product: PurchaseProduct }) {
  const { state, interactionLocked, addItem } = useStorefront();
  const { isPending, runAction } = useLocalAction(interactionLocked);
  const [quantity, setQuantity] = useState(MIN_ITEM_QUANTITY);

  return (
    <div className={styles.detailPage}>
      <nav className={styles.breadcrumb} aria-label="현재 위치">
        <ol>
          <li><StoreLink href="/" locked={interactionLocked}>전체 상품</StoreLink></li>
          <li aria-current="page">{product.name}</li>
        </ol>
      </nav>
      <article className={styles.detail}>
        <div className={styles.detailMedia}>
          <span className={styles.recommendationBadge}>오늘의 추천</span>
          <ProductImage product={product} />
          <p className={styles.imageCaption}>상품 이미지는 실제 상품 사진이 아닌 예시입니다.</p>
        </div>
        <div className={styles.detailInfo}>
          <header className={styles.detailHeading}>
            <p className={styles.detailEyebrow}>신선한 장보기</p>
            <h1 className="text-headline-lg">{product.name}</h1>
            <p className={styles.detailDescription}>필요한 만큼 담고, 주문 전 수량을 다시 확인해 보세요.</p>
            <p className={styles.detailPrice}>{formatWon(product.priceKrw)}</p>
          </header>
          <dl className={styles.productFacts}>
            <div><dt>배송비</dt><dd>할인 전 상품 금액 {formatWon(state.cart.shippingPolicy.freeShippingThresholdKrw)} 이상 무료배송 · 미만 {formatWon(state.cart.shippingPolicy.feeKrw)}</dd></div>
            <div><dt>주문 안내</dt><dd>모의 주문으로 진행되며 실제 결제는 발생하지 않습니다.</dd></div>
          </dl>
          <div className={styles.purchasePanel}>
            <div className={styles.quantityRow}>
              <div>
                <p className={styles.quantityLabel}>구매 수량</p>
                <p className={styles.quantityHint}>한 번에 최대 99개까지 담을 수 있습니다.</p>
              </div>
              <QuantityControl label={product.name} quantity={quantity} onChange={setQuantity} locked={interactionLocked} />
            </div>
            <div className={styles.detailActions}>
              <ActionButton
                type="button"
                variant="primary"
                locked={interactionLocked}
                aria-busy={isPending || undefined}
                aria-label={`${product.name} ${quantity}개 담기`}
                onClick={() => runAction(() => addItem(product.id, quantity))}
              >
                장바구니에 담기
              </ActionButton>
              <StoreLink href="/cart" variant="secondary" locked={interactionLocked}>장바구니 보기</StoreLink>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
}
