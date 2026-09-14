"use client";

import { formatWon } from "@/lib/commerce/format";
import type { CartSummaryItem } from "@/lib/commerce/types";
import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from "@/lib/server/commerce/quantity";
import { StoreLink } from "./Controls";
import QuantityControl from "./QuantityControl";
import PurchaseSteps from "./PurchaseSteps";
import { useStorefront } from "./StorefrontProvider";
import useLocalAction from "./useLocalAction";
import styles from "./flow.module.css";

type CartItemProps = {
  item: CartSummaryItem;
  interactionLocked: boolean;
  setQuantity: (productId: string, quantity: number) => Promise<void>;
  removeItem: (productId: string) => Promise<void>;
};

function CartItem({ item, interactionLocked, setQuantity, removeItem }: CartItemProps) {
  const { isPending, activeActionKey, runAction } = useLocalAction(interactionLocked);
  const quantityPending = isPending && activeActionKey === "quantity";
  const removePending = isPending && activeActionKey === "remove";

  return (
    <article aria-label={`${item.name} 장바구니`} className={styles.cartItem} aria-busy={isPending || undefined}>
      <div className={styles.itemInfo}>
        <h3>
          {item.activeStatus ? (
            <StoreLink href={`/products/${item.productId}`} locked={interactionLocked} className={styles.itemLink}>{item.name}</StoreLink>
          ) : item.name}
        </h3>
        <p className={styles.muted}>{formatWon(item.unitPriceKrw)} / 개</p>
        {item.activeStatus ? null : <p className={styles.unavailable}>판매중단 · 삭제만 가능합니다.</p>}
      </div>
      {item.activeStatus ? (
        <QuantityControl
          label={item.name}
          quantity={item.quantity}
          locked={interactionLocked}
          busy={quantityPending}
          onChange={(quantity) => runAction(() => setQuantity(item.productId, quantity), "quantity")}
        />
      ) : <p>{item.quantity}개</p>}
      <p className={styles.itemPrice}>{formatWon(item.lineTotalKrw)}</p>
      <button
        type="button"
        className={styles.remove}
        aria-label={`${item.name} 삭제`}
        aria-disabled={interactionLocked || undefined}
        aria-busy={removePending || undefined}
        onClick={interactionLocked ? undefined : () => runAction(() => removeItem(item.productId), "remove")}
      >삭제</button>
    </article>
  );
}

export default function CartPage() {
  const { state, interactionLocked, setQuantity, removeItem } = useStorefront();
  const { cart, user } = state;
  const hasInactiveProduct = cart.items.some((item) => !item.activeStatus);

  return (
    <section className={styles.page}>
      <div className={styles.heading}>
        <h1>장바구니</h1>
        <PurchaseSteps current="cart" />
      </div>
      {cart.items.length === 0 ? (
        <div className={styles.empty}>
          <p>장바구니가 비어 있습니다.</p>
          <p className={styles.muted}>오늘 필요한 상품을 담아 보세요.</p>
          <StoreLink href="/" variant="primary" locked={interactionLocked}>상품 둘러보기</StoreLink>
        </div>
      ) : (
        <div className={styles.columns}>
          <div className={styles.contentPanel}>
            <div className={styles.sectionHeading}>
              <h2>{user.name}님의 장바구니</h2>
              <span className={styles.muted}>상품 {cart.items.length}종</span>
            </div>
            <div>
              {cart.items.map((item) => (
                <CartItem key={item.productId} item={item} interactionLocked={interactionLocked} setQuantity={setQuantity} removeItem={removeItem} />
              ))}
            </div>
            <p className={styles.hint}>상품별 수량은 {MIN_ITEM_QUANTITY}~{MAX_ITEM_QUANTITY}개까지 선택할 수 있습니다.</p>
          </div>
          <aside className={styles.summary} aria-label="장바구니 금액 요약">
            <h2>주문 예상 금액</h2>
            <dl className={styles.amounts}>
              <div><dt>상품 금액</dt><dd>{formatWon(cart.subtotalKrw)}</dd></div>
              <div><dt>쿠폰 할인</dt><dd>{cart.discountKrw > 0 ? `-${formatWon(cart.discountKrw)}` : formatWon(0)}</dd></div>
              <div><dt>배송비</dt><dd>{formatWon(cart.shippingKrw)} {cart.shippingKrw === 0 ? <span className={styles.muted}>(무료)</span> : null}</dd></div>
              <div className={styles.total}><dt>최종 결제 금액</dt><dd>{formatWon(cart.totalKrw)}</dd></div>
            </dl>
            <p className={styles.muted}>
              {cart.freeShippingRemainingKrw > 0
                ? `무료배송까지 ${formatWon(cart.freeShippingRemainingKrw)} 더 담아 주세요.`
                : "무료배송 조건을 충족했습니다."}
            </p>
            <StoreLink href="/checkout" variant="primary" locked={interactionLocked || hasInactiveProduct}>주문 확인하기</StoreLink>
            {hasInactiveProduct ? <p className={styles.unavailable}>판매중단 상품을 삭제한 뒤 주문해 주세요.</p> : null}
            <p className={styles.muted}>다음 단계에서 상품과 금액을 확인한 뒤 모의 주문을 진행합니다.</p>
          </aside>
        </div>
      )}
    </section>
  );
}
