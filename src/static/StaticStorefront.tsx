"use client";

/**
 * 정적 미리보기(GitHub Pages)의 껍데기 — 서버 판의 `(store)/layout.tsx` 가 하는 일을 브라우저 안에서 대신한다.
 *
 * 화면 컴포넌트(StorefrontProvider · StoreShell)는 서버 판과 같은 것을 쓴다. 다른 것은 「행동」뿐이다:
 * 장바구니는 이 탭의 메모리에만 있고(새로고침하면 비워진다), 주문 · 쿠폰은 동작하지 않는다는 사실을 돌려준다.
 * 방문 · 검색 · 장바구니 같은 행동 기록은 어디에도 남기지 않는다.
 */
import { useMemo, useRef, type ReactNode } from "react";
import StorefrontProvider from "@/components/storefront/StorefrontProvider";
import StoreShell from "@/components/storefront/StoreShell";
import type { PurchaseActionResult, PurchaseActions, PurchaseProduct } from "@/lib/commerce/types";
import type { ShippingPolicy } from "@/lib/server/commerce/models";
import { buildState, changeCart, SERVER_ONLY_MESSAGE, type CartLines } from "./cart";
import styles from "./static.module.css";

type Props = {
  children: ReactNode;
  products: PurchaseProduct[];
  shippingPolicy: ShippingPolicy;
};

export default function StaticStorefront({ children, products, shippingPolicy }: Props) {
  const lines = useRef<CartLines>(new Map());
  const initialState = useMemo(() => buildState(products, shippingPolicy, new Map()), [products, shippingPolicy]);

  const actions = useMemo<PurchaseActions>(() => {
    const apply = (change: Parameters<typeof changeCart>[3]): Promise<PurchaseActionResult> => {
      const outcome = changeCart(products, shippingPolicy, lines.current, change);
      lines.current = outcome.lines;
      return Promise.resolve(outcome.result);
    };
    const serverOnly = (): Promise<PurchaseActionResult> => Promise.resolve({ ok: false, message: SERVER_ONLY_MESSAGE });

    return {
      addItem: (productId, quantity = 1) => apply({ kind: "add", productId, quantity }),
      setQuantity: (productId, quantity) => apply({ kind: "set", productId, quantity }),
      removeItem: (productId) => apply({ kind: "remove", productId }),
      setCoupon: serverOnly,
      checkout: serverOnly,
    };
  }, [products, shippingPolicy]);

  return (
    <>
      <p className={styles.banner} role="note">
        <strong>정적 미리보기</strong>
        <span>
          상품 둘러보기와 장바구니 담기만 됩니다. 주문 · 쿠폰 · 알림 · 행동 기록은 서버로 띄운 쇼핑몰에서만 동작합니다.
        </span>
      </p>
      <StorefrontProvider initialState={initialState} actions={actions}>
        <StoreShell>{children}</StoreShell>
      </StorefrontProvider>
    </>
  );
}
