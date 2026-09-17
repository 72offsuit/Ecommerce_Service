"use client";

import { formatWon } from "@/lib/commerce/format";
import { ActionButton, StoreLink } from "./Controls";
import PurchaseSteps from "./PurchaseSteps";
import { useStorefront } from "./StorefrontProvider";
import useLocalAction from "./useLocalAction";
import styles from "./flow.module.css";

const couponDateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export default function CheckoutPage() {
  const { state, interactionLocked, setCoupon, placeOrder } = useStorefront();
  const { isPending, activeActionKey, runAction } = useLocalAction(interactionLocked);
  const { user, cart, coupons } = state;
  const checkoutPending = isPending && activeActionKey === "checkout";
  const hasInactiveProduct = cart.items.some((item) => !item.activeStatus);

  return (
    <section className={styles.page}>
      <div className={styles.heading}>
        <h1>주문 확인</h1>
        <PurchaseSteps current="checkout" />
      </div>
      {cart.items.length === 0 ? (
        <div className={styles.empty}>
          <p>주문할 상품이 없습니다.</p>
          <p className={styles.muted}>장바구니에 상품을 담은 후 다시 확인해 주세요.</p>
          <StoreLink href="/" variant="primary" locked={interactionLocked}>상품 둘러보기</StoreLink>
        </div>
      ) : (
        <div className={styles.columns}>
          <div className={styles.checkoutContent}>
            <section>
              <div className={styles.sectionHeading}>
                <h2>주문 상품</h2>
                <span className={styles.muted}>상품 {cart.items.length}종</span>
              </div>
              <div>
                {cart.items.map((item) => (
                  <article key={item.productId} aria-label={`${item.name} 주문 상품`} className={styles.orderItem}>
                    <div className={styles.itemInfo}>
                      <h3>{item.name}</h3>
                      <p className={styles.muted}>{formatWon(item.unitPriceKrw)} / 개</p>
                      {item.activeStatus ? null : <p className={styles.unavailable}>판매중단</p>}
                    </div>
                    <p>{item.quantity}개</p>
                    <p className={styles.itemPrice}>{formatWon(item.lineTotalKrw)}</p>
                  </article>
                ))}
              </div>
              <div className={styles.editCart}>
                <StoreLink href="/cart" variant="secondary" locked={interactionLocked}>장바구니 수정하기</StoreLink>
              </div>
            </section>
            <section>
              <div className={styles.sectionHeading}><h2>쿠폰</h2></div>
              {coupons.length === 0 ? (
                <p className={styles.couponEmpty}>사용 가능한 쿠폰이 없습니다.</p>
              ) : (
                <fieldset className={styles.couponFieldset}>
                  <legend className={styles.visuallyHidden}>사용할 쿠폰 선택</legend>
                  <div className={styles.couponOptions}>
                    <label className={styles.couponOption} aria-busy={isPending && activeActionKey === "coupon:none" || undefined}>
                      <input
                        type="radio"
                        name="coupon"
                        checked={cart.selectedCoupon === null}
                        aria-disabled={interactionLocked || undefined}
                        onClick={interactionLocked ? (event) => event.preventDefault() : undefined}
                        onChange={() => runAction(() => setCoupon(null), "coupon:none")}
                      />
                      <span className={styles.couponOptionText}>쿠폰 사용 안 함</span>
                    </label>
                    {coupons.map(({ coupon, applicable, unavailableReason, missingAmountKrw }) => {
                      const benefit = coupon.kind === "fixed" ? `${formatWon(coupon.amountKrw)} 할인` : `${coupon.rateBps / 100}% 할인`;
                      const selected = cart.selectedCoupon?.coupon.id === coupon.id;
                      const hasValidity = coupon.validFrom !== null || coupon.validTo !== null;
                      const validity = coupon.validFrom && coupon.validTo
                        ? `사용 기간 ${couponDateFormatter.format(new Date(coupon.validFrom))} ~ ${couponDateFormatter.format(new Date(coupon.validTo))}`
                        : coupon.validFrom
                          ? `사용 기간 ${couponDateFormatter.format(new Date(coupon.validFrom))}부터`
                          : coupon.validTo
                            ? `사용 기간 ${couponDateFormatter.format(new Date(coupon.validTo))}까지`
                            : undefined;
                      const describedBy = [
                        coupon.minimumOrderAmountKrw > 0 ? `coupon-${coupon.id}-minimum` : null,
                        hasValidity ? `coupon-${coupon.id}-validity` : null,
                        unavailableReason ? `coupon-${coupon.id}-reason` : null,
                      ].filter(Boolean).join(" ") || undefined;

                      return (
                        <label key={coupon.id} className={styles.couponOption} aria-busy={isPending && activeActionKey === `coupon:${coupon.id}` || undefined}>
                          <input
                            type="radio"
                            name="coupon"
                            checked={selected}
                            disabled={!applicable}
                            aria-disabled={interactionLocked || undefined}
                            aria-label={`${coupon.name}, ${benefit}`}
                            aria-describedby={describedBy}
                            onClick={interactionLocked ? (event) => event.preventDefault() : undefined}
                            onChange={() => runAction(() => setCoupon(coupon.id), `coupon:${coupon.id}`)}
                          />
                          <span className={styles.couponOptionText}>
                            <span>{coupon.name}</span>
                            <span className={styles.muted}>{benefit}</span>
                            {coupon.minimumOrderAmountKrw > 0 ? (
                              <span id={`coupon-${coupon.id}-minimum`} className={styles.muted}>할인 전 상품 금액 {formatWon(coupon.minimumOrderAmountKrw)} 이상</span>
                            ) : null}
                            {validity ? <span id={`coupon-${coupon.id}-validity`} className={styles.muted}>{validity}</span> : null}
                            {unavailableReason ? (
                              <span id={`coupon-${coupon.id}-reason`} className={styles.couponUnavailable}>
                                {unavailableReason}{missingAmountKrw ? ` ${formatWon(missingAmountKrw)} 더 담아주세요.` : ""}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}
            </section>
            <section>
              <div className={styles.sectionHeading}><h2>주문자 정보</h2></div>
              <dl className={styles.details}><div><dt>테스트 사용자</dt><dd>{user.name}</dd></div></dl>
            </section>
            <section>
              <div className={styles.sectionHeading}><h2>배송 및 결제 안내</h2></div>
              <dl className={styles.details}>
                <div><dt>배송비</dt><dd>{cart.shippingKrw === 0 ? "무료배송" : formatWon(cart.shippingKrw)}</dd></div>
                <div><dt>배송지</dt><dd>모의 주문으로 배송지를 입력하지 않습니다.</dd></div>
                <div><dt>결제 방식</dt><dd>모의 결제 · 실제 결제가 이루어지지 않습니다.</dd></div>
              </dl>
            </section>
          </div>
          <aside className={styles.summary} aria-label="주문 금액 요약">
            <h2>결제 금액</h2>
            <dl className={styles.amounts}>
              <div><dt>상품 금액</dt><dd>{formatWon(cart.subtotalKrw)}</dd></div>
              <div><dt>쿠폰 할인</dt><dd>{cart.discountKrw > 0 ? `-${formatWon(cart.discountKrw)}` : formatWon(0)}</dd></div>
              <div><dt>배송비</dt><dd>{formatWon(cart.shippingKrw)} {cart.shippingKrw === 0 ? <span className={styles.muted}>(무료)</span> : null}</dd></div>
              <div className={styles.total}><dt>최종 결제 금액</dt><dd>{formatWon(cart.totalKrw)}</dd></div>
            </dl>
            <p className={styles.muted}>할인 전 상품 금액 {formatWon(cart.shippingPolicy.freeShippingThresholdKrw)} 이상 무료배송</p>
            <ActionButton locked={interactionLocked || hasInactiveProduct} aria-busy={checkoutPending || undefined} onClick={() => runAction(placeOrder, "checkout")}>
              모의 주문하기
            </ActionButton>
            {hasInactiveProduct ? <p className={styles.unavailable}>판매중단 상품을 장바구니에서 삭제해 주세요.</p> : null}
            <p className={styles.muted}>상품과 수량을 확인해 주세요. 주문이 완료되면 장바구니가 비워집니다.</p>
          </aside>
        </div>
      )}
    </section>
  );
}
