import type { PurchaseProduct } from "@/lib/commerce/types";
import HomeHero from "./HomeHero";
import ProductListing from "./ProductListing";
import ProductShelf from "./ProductShelf";
import ProductRecommendations from "./ProductRecommendations";
import { curateProducts } from "./productCuration";
import styles from "./home.module.css";

export default function ShopHome({ products, onSearch }: { products: PurchaseProduct[]; onSearch?: () => void }) {
  const todayPicks = curateProducts(products, ["fresh_food", "dairy", "beverage", "meal_solution"], 4);
  const essentials = curateProducts(products, ["meal_solution", "fresh_food", "dairy", "household"], 4);

  return (
    <div className={styles.home}>
      <div className={styles.featured}>
        <HomeHero products={products} />
        <ProductRecommendations products={todayPicks} />
      </div>
      <div className={styles.buyAgain}>
        <ProductShelf
          id="essentials"
          title="장보기 기본 재료"
          description="식탁에 자주 쓰는 재료를 둘러보세요."
          products={essentials}
        />
      </div>
      <div className={styles.allProducts}>
        <ProductListing products={products} onSearch={onSearch} />
      </div>
    </div>
  );
}
