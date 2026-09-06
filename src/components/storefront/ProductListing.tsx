import type { PurchaseProduct } from "@/lib/commerce/types";
import ProductShelf from "./ProductShelf";

export default function ProductListing({ products }: { products: PurchaseProduct[] }) {
  return (
    <ProductShelf
      id="all-products"
      title="전체 상품"
      description={`전체 상품 ${products.length}개, 필요한 상품을 한눈에 둘러보세요.`}
      products={products}
    />
  );
}
