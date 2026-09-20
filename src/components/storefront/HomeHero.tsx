"use client";

import type { PurchaseProduct } from "@/lib/commerce/types";
import { formatWon } from "@/lib/commerce/format";
import ProductImage from "./ProductImage";
import { StoreLink } from "./Controls";
import { useStorefront } from "./StorefrontProvider";
import { heroBanners } from "./heroBanners";
import { curateProducts } from "./productCuration";
import useHeroCarousel from "./useHeroCarousel";
import styles from "./home.module.css";

export default function HomeHero({ products }: { products: PurchaseProduct[] }) {
  const { state, interactionLocked } = useStorefront();
  const carousel = useHeroCarousel(heroBanners.length, interactionLocked);
  const banner = heroBanners[carousel.activeIndex];
  const bannerProducts = curateProducts(products, banner.categories, 3);

  return (
    <section
      className={`${styles.hero} ${styles[banner.id] ?? ""}`}
      aria-label="장보기 기획전"
      aria-roledescription="캐러셀"
      onMouseEnter={() => carousel.setHovered(true)}
      onMouseLeave={() => carousel.setHovered(false)}
      onFocusCapture={() => carousel.setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) carousel.setFocused(false);
      }}
    >
      <div aria-live={carousel.rotating ? "off" : "polite"} aria-atomic="true">
        <div key={banner.id} className={styles.heroSlide} role="group" aria-roledescription="슬라이드" aria-label={`${carousel.activeIndex + 1} / ${heroBanners.length}`}>
          <div className={styles.heroCopy}>
            <p className={styles.heroIntro}>{banner.intro}</p>
            <h1 id="home-title">{banner.title}</h1>
            <p className={styles.heroDescription}>{banner.description[0]}<br />{banner.description[1]}</p>
            <ul className={styles.heroBenefits} aria-label="구매 안내">
              <li>{formatWon(state.cart.shippingPolicy.freeShippingThresholdKrw)} 이상 무료배송</li>
              <li>간편한 주문 확인</li>
            </ul>
            <div className={styles.heroActions}>
              <StoreLink href={banner.link.href} variant="primary" locked={interactionLocked}>{banner.link.label}</StoreLink>
              <StoreLink href="#all-products" locked={interactionLocked}>전체 상품 보기</StoreLink>
            </div>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <div className={styles.heroCircle} />
            <span className={styles.heroArtLabel}>CURATED GROCERY</span>
            {bannerProducts.map((product, index) => (
              <div key={product.id} className={`${styles.heroProduct} ${styles[`heroProduct${index}`]}`}>
                <ProductImage product={product} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className={styles.heroControls}>
        <div className={styles.heroDots}>
          {heroBanners.map((slide, index) => (
            <button key={slide.id} type="button" className={styles.heroDot} aria-label={`${index + 1}번 배너 보기`} aria-current={index === carousel.activeIndex ? "true" : undefined} aria-disabled={interactionLocked || undefined} onClick={interactionLocked ? undefined : () => carousel.showSlide(index)}>
              <span />
            </button>
          ))}
        </div>
        <div className={styles.heroNavigation}>
          <span className={styles.heroCount} aria-hidden="true">{carousel.activeIndex + 1} / {heroBanners.length}</span>
          <button type="button" aria-label="이전 배너" aria-disabled={interactionLocked || undefined} onClick={interactionLocked ? undefined : () => carousel.showSlide(carousel.activeIndex - 1)}>‹</button>
          <button type="button" aria-label="다음 배너" aria-disabled={interactionLocked || undefined} onClick={interactionLocked ? undefined : () => carousel.showSlide(carousel.activeIndex + 1)}>›</button>
          <button type="button" aria-label={carousel.autoplayEnabled ? "자동 전환 일시정지" : "자동 전환 재생"} aria-disabled={interactionLocked || undefined} onClick={interactionLocked ? undefined : carousel.toggleAutoplay}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              {carousel.autoplayEnabled ? <path d="M4 3h3v10H4zm5 0h3v10H9z" /> : <path d="m4 2 10 6-10 6z" />}
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
