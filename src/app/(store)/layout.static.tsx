// 정적 미리보기(STATIC_EXPORT=1)의 매장 레이아웃. 서버 판(`layout.tsx`)은 쿠키로 고객을 찾고 DB 의 장바구니와
// 서버 액션을 넘기지만, 여기에는 서버가 없다 — 시드 상품과 배송 정책만 넘기고 행동은 브라우저 안에서 처리한다.
import type { ReactNode } from "react";
import { getShippingPolicy } from "@/lib/server/commerce/shipping";
import { staticProducts } from "@/static/catalog";
import StaticStorefront from "@/static/StaticStorefront";

export default function StaticStoreLayout({ children }: { children: ReactNode }) {
  return (
    <StaticStorefront products={staticProducts()} shippingPolicy={getShippingPolicy()}>
      {children}
    </StaticStorefront>
  );
}
