import type { PurchaseProduct } from "@/lib/commerce/types";
import HomeHero from "./HomeHero";
import ProductListing from "./ProductListing";
import ProductShelf from "./ProductShelf";
import ProductRecommendations from "./ProductRecommendations";
import styles from "./home.module.css";

function pickProducts(products: PurchaseProduct[], preferredIds: string[]) {
  const preferred = preferredIds.flatMap((id) => products.filter((product) => product.id === id));
  return [...preferred, ...products.filter((product) => !preferredIds.includes(product.id))].slice(0, 4);
}

export default function ShopHome({ products }: { products: PurchaseProduct[] }) {
  const todayPicks = pickProducts(products, ["dummyjson-16", "dummyjson-21", "dummyjson-23", "dummyjson-24"]);
  const buyAgain = pickProducts(products, ["dummyjson-23", "dummyjson-20", "dummyjson-25", "dummyjson-27"]);

  return (
    <div className={styles.home}>
      <div className={styles.featured}>
        <HomeHero products={products} />
        <ProductRecommendations products={todayPicks} />
      </div>
      <div className={styles.buyAgain}>
        <ProductShelf
          id="buy-again"
          title="다시 담고 싶은 상품"
          description="식탁에 늘 필요한 기본 재료를 모았어요."
          badge="샘플 추천"
          products={buyAgain}
        />
      </div>
      <div className={styles.allProducts}>
        <ProductListing products={products} />
      </div>
    </div>
  );
}
