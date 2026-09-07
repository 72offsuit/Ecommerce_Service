"use client";

import Link from "next/link";
import { formatWon } from "@/lib/commerce/format";
import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from "@/lib/server/commerce/quantity";
import { ActionButton, StoreLink } from "./Controls";
import QuantityControl from "./QuantityControl";
import PurchaseSteps from "./PurchaseSteps";
import { useStorefront } from "./StorefrontProvider";
import styles from "./flow.module.css";

export default function CartPage() {
  const { state, pending, switchingUserId, setQuantity, removeItem } = useStorefront();
  const { cart, user } = state;

  return (
    <section className={styles.page}>
      <div className={styles.heading}>
        <h1>장바구니</h1>
        <PurchaseSteps current="cart" />
      </div>
      {switchingUserId ? (
        <p className={styles.empty}>선택한 사용자의 장바구니를 불러오고 있습니다.</p>
      ) : cart.items.length === 0 ? (
        <div className={styles.empty}>
          <p>장바구니가 비어 있습니다.</p>
          <p className={styles.muted}>오늘 필요한 상품을 담아 보세요.</p>
          <StoreLink href="/" variant="primary">상품 둘러보기</StoreLink>
        </div>
      ) : (
        <div className={styles.columns} aria-busy={pending}>
          <div className={styles.contentPanel}>
            <div className={styles.sectionHeading}>
              <h2>{user.name}님의 장바구니</h2>
              <span className={styles.muted}>상품 {cart.items.length}종</span>
            </div>
            <div>
              {cart.items.map((item) => (
                <article key={item.productId} aria-label={`${item.name} 장바구니`} className={styles.cartItem}>
                  <div className={styles.itemInfo}>
                    <h3><Link href={`/products/${item.productId}`}>{item.name}</Link></h3>
                    <p className={styles.muted}>{formatWon(item.unitPriceKrw)} / 개</p>
                  </div>
                  <QuantityControl
                    label={item.name}
                    quantity={item.quantity}
                    disabled={pending}
                    onChange={(quantity) => { void setQuantity(item.productId, quantity); }}
                  />
                  <p className={styles.itemPrice}>{formatWon(item.lineTotalKrw)}</p>
                  <button
                    type="button"
                    className={styles.remove}
                    aria-label={`${item.name} 삭제`}
                    disabled={pending}
                    onClick={() => { void removeItem(item.productId); }}
                  >삭제</button>
                </article>
              ))}
            </div>
            <p className={styles.hint}>상품별 수량은 {MIN_ITEM_QUANTITY}~{MAX_ITEM_QUANTITY}개까지 선택할 수 있습니다.</p>
          </div>
          <aside className={styles.summary} aria-label="장바구니 금액 요약">
            <h2>주문 예상 금액</h2>
            <dl className={styles.amounts}>
              <div><dt>상품 금액</dt><dd>{formatWon(cart.subtotalKrw)}</dd></div>
              <div><dt>쿠폰 할인</dt><dd>{cart.discountKrw > 0 ? `-${formatWon(cart.discountKrw)}` : formatWon(0)}</dd></div>
              <div><dt>배송비</dt><dd>{formatWon(cart.shippingKrw)} <span className={styles.muted}>(무료)</span></dd></div>
              <div className={styles.total}><dt>최종 결제 금액</dt><dd>{formatWon(cart.totalKrw)}</dd></div>
            </dl>
            {pending ? (
              <ActionButton disabled>주문 확인하기</ActionButton>
            ) : (
              <StoreLink href="/checkout" variant="primary">주문 확인하기</StoreLink>
            )}
            <p className={styles.muted}>다음 단계에서 상품과 금액을 확인한 뒤 모의 주문을 진행합니다.</p>
          </aside>
        </div>
      )}
    </section>
  );
}
