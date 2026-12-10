"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { formatWon } from "@/lib/commerce/format";
import { publicPath } from "@/lib/commerce/public-path";
import { StoreLink } from "./Controls";
import NotificationInbox from "./NotificationInbox";
import { useStorefront } from "./StorefrontProvider";
import styles from "./shell.module.css";

export default function StoreShell({ children, onPageVisit }: { children: ReactNode; onPageVisit?: (pathname: string) => Promise<void> }) {
  const pathname = usePathname();
  const lastVisitedPath = useRef<string | null>(null);
  useEffect(() => {
    if (onPageVisit && pathname !== lastVisitedPath.current) {
      lastVisitedPath.current = pathname;
      void onPageVisit(pathname).catch(() => {});
    }
  }, [pathname, onPageVisit]);
  const { state, interactionLocked, error, notice } = useStorefront();
  const quantity = state.cart.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className={styles.shell}>
      <a className={styles.skipLink} href="#store-content">본문으로 건너뛰기</a>
      <header className={styles.header}>
        <div className={styles.announcement}>
          <div className={`${styles.container} ${styles.announcementContent}`}>
            <p><strong>오늘의 장보기</strong> 필요한 상품을 골라 간편하게 주문해 보세요.</p>
            <span>{formatWon(state.cart.shippingPolicy.freeShippingThresholdKrw)} 이상 무료배송</span>
          </div>
        </div>
        <div className={`${styles.container} ${styles.headerRow}`}>
          <StoreLink href="/" locked={interactionLocked} className={styles.brand} aria-label="장보기 홈">
            <Image src={publicPath("/brand/service-logo.svg")} alt="" width={36} height={36} unoptimized priority className={styles.brandMark} />
            장보기<span aria-hidden="true">.</span>
          </StoreLink>
          <div className={styles.utilities}>
            <NotificationInbox key={pathname} interactionLocked={interactionLocked} />
            <StoreLink href="/cart" locked={interactionLocked} className={styles.cartLink} aria-label={`장바구니 ${quantity}개`}>
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 3h2l2 13h12l2-9H6" />
                <circle cx="9" cy="20" r="1" />
                <circle cx="18" cy="20" r="1" />
              </svg>
              <span>장바구니</span>
              <span className={styles.cartCount}>{quantity}</span>
            </StoreLink>
          </div>
        </div>
        <nav className={`${styles.container} ${styles.navigation}`} aria-label="주요 메뉴">
          <StoreLink href="/" locked={interactionLocked} aria-current={pathname === "/" ? "page" : undefined}>홈</StoreLink>
          <StoreLink href="/products" locked={interactionLocked} aria-current={pathname === "/products" ? "page" : undefined}>전체 상품</StoreLink>
          <StoreLink href="/cart" locked={interactionLocked} aria-current={pathname === "/cart" ? "page" : undefined}>장바구니</StoreLink>
        </nav>
      </header>
      <main id="store-content" className={`${styles.container} ${styles.content}`}>
        <p role="status" aria-live="polite" className={styles.visuallyHidden}>{interactionLocked ? "요청을 처리하고 있습니다." : ""}</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {notice && (
          <div role="status" className={styles.notice}>
            <p>{notice}</p>
            <StoreLink href="/cart" locked={interactionLocked}>장바구니 보기</StoreLink>
          </div>
        )}
        {children}
      </main>
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles.footerContent}`}>
          <div className={styles.footerIdentity}>
            <p className={styles.footerBrand}>장보기<span aria-hidden="true">.</span></p>
            <p>매일 필요한 상품을 가볍게 담아보세요.</p>
          </div>
          <p className={styles.footerNotice}>이 서비스의 주문은 체험용으로 기록됩니다.<br />실제 결제와 배송은 진행되지 않습니다.</p>
        </div>
      </footer>
    </div>
  );
}
