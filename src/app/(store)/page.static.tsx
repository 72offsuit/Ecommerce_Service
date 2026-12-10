import ShopHome from "@/components/storefront/ShopHome";
import { staticProducts } from "@/static/catalog";

export const metadata = { title: { absolute: "장보기" } };

export default function StaticHomePage() {
  return <ShopHome products={staticProducts()} />;
}
