import ShopHome from "@/components/storefront/ShopHome";
import { getProducts } from "@/lib/server/commerce/storefront";

export const metadata = { title: { absolute: "장보기" } };

export default function HomePage() {
  return <ShopHome products={getProducts()} />;
}
