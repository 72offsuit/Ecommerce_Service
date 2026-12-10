import ProductListing from "@/components/storefront/ProductListing";
import { staticProducts } from "@/static/catalog";

export const metadata = { title: "전체 상품" };

// 검색 기록(onSearch)은 넘기지 않는다 — 정적 미리보기는 행동을 기록하지 않는다.
export default function StaticProductsPage() {
  return <ProductListing products={staticProducts()} />;
}
