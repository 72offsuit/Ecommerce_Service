"use client";

import { formatOrderTime, formatWon } from "@/lib/commerce/format";
import type { Order } from "@/lib/server/commerce/models";
import { StoreLink } from "./Controls";
import PurchaseSteps from "./PurchaseSteps";
import { useStorefront } from "./StorefrontProvider";
import styles from "./flow.module.css";

export default function OrderComplete({ order }: { order: Order }) {
  const { state, interactionLocked } = useStorefront();

  if (state.user.id !== order.userId) {
    return <p className={styles.empty}>선택한 사용자의 화면으로 이동하고 있습니다.</p>;
  }

  return (
    <section className={styles.page}>
      <div className={`${styles.heading} ${styles.completeHeading}`}>
        <span className={styles.completeMark} aria-hidden="true">✓</span>
        <h1>주문이 완료되었습니다</h1>
        <p className={styles.muted}>모의 주문이 정상적으로 저장되었습니다. 실제 결제와 배송은 진행되지 않습니다.</p>
        <PurchaseSteps current="complete" />
      </div>
      <div className={styles.columns}>
        <section className={styles.contentPanel}>
          <div className={styles.sectionHeading}><h2>주문한 상품</h2></div>
          <div>
            {order.items.map((item) => (
              <article key={item.productId} aria-label={`${item.name} 주문 내역`} className={styles.orderItem}>
                <div className={styles.itemInfo}>
                  <h3>{item.name}</h3>
                  <p className={styles.muted}>{formatWon(item.unitPriceKrw)} / 개</p>
                </div>
                <p>{item.quantity}개</p>
                <p className={styles.itemPrice}>{formatWon(item.unitPriceKrw * item.quantity)}</p>
              </article>
            ))}
          </div>
        </section>
        <aside className={styles.summary} aria-label="완료된 주문 정보">
          <h2>주문 정보</h2>
          <dl className={styles.receiptDetails}>
            <div><dt>주문번호</dt><dd>{order.id}</dd></div>
            <div><dt>주문 시각</dt><dd><time dateTime={order.createdAt}>{formatOrderTime(order.createdAt)} (한국 시간)</time></dd></div>
            <div><dt>사용 쿠폰</dt><dd>{order.coupon?.name ?? "사용 안 함"}</dd></div>
            <div><dt>상품 금액</dt><dd>{order.subtotalKrw === null ? "알 수 없음" : formatWon(order.subtotalKrw)}</dd></div>
            <div><dt>쿠폰 할인</dt><dd>{order.discountKrw === null ? "알 수 없음" : order.discountKrw > 0 ? `-${formatWon(order.discountKrw)}` : formatWon(0)}</dd></div>
            <div><dt>배송비</dt><dd>{order.shippingKrw === null ? "알 수 없음" : <>{formatWon(order.shippingKrw)} {order.shippingKrw === 0 ? <span className={styles.muted}>(무료)</span> : null}</>}</dd></div>
            <div><dt>주문 당시 배송 정책</dt><dd>{order.shippingPolicy
              ? `할인 전 상품 금액 ${formatWon(order.shippingPolicy.freeShippingThresholdKrw)} 이상 무료배송 · 기본 배송비 ${formatWon(order.shippingPolicy.feeKrw)}`
              : "알 수 없음"}</dd></div>
            <div className={styles.total}><dt>최종 결제 금액</dt><dd>{formatWon(order.totalKrw)}</dd></div>
          </dl>
          <StoreLink href="/" variant="primary" locked={interactionLocked}>계속 쇼핑하기</StoreLink>
        </aside>
      </div>
    </section>
  );
}
