/**
 * 정적 미리보기(GitHub Pages)가 보여 주는 상품 — 빌드할 때 시드 자료에서 고정한다.
 *
 * 서버 판은 DB 의 판매 중 상품을 읽는다(`getProducts`). 정적 판에는 DB 가 없으므로 DB 를 채우는 바로 그 시드
 * (`seed-data.ts`)에서 판매 중인 상품만 골라 쓴다. 가격 · 이름을 여기서 다시 적지 않는다.
 */
import { publicPath } from "@/lib/commerce/public-path";
import type { PurchaseProduct } from "@/lib/commerce/types";
import { seedProducts } from "@/lib/server/commerce/seed-data";

export function staticProducts(): PurchaseProduct[] {
  return seedProducts
    .filter(({ activeStatus }) => activeStatus)
    .map(({ id, name, priceKrw, imageUrl, category }) => ({
      id,
      name,
      priceKrw,
      imageUrl: publicPath(imageUrl),
      category,
    }));
}

export function staticProduct(productId: string): PurchaseProduct | null {
  return staticProducts().find(({ id }) => id === productId) ?? null;
}
