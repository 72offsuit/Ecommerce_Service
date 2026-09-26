import ProductListing from "@/components/storefront/ProductListing";
import { getProducts } from "@/lib/server/commerce/storefront";
import { recordSearchAction } from "../../actions";

export const metadata = { title: "전체 상품" };

export default function ProductsPage() {
  return <ProductListing products={getProducts()} onSearch={recordSearchAction} />;
}
