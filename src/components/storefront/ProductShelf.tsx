import type { PurchaseProduct } from "@/lib/commerce/types";
import ProductCard from "./ProductCard";
import catalogStyles from "./catalog.module.css";
import styles from "./home.module.css";

type Props = {
  id: string;
  title: string;
  description: string;
  products: PurchaseProduct[];
  badge?: string;
};

export default function ProductShelf({ id, title, description, products, badge }: Props) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={styles.shelf}>
      <header className={styles.shelfHeading}>
        <div>
          <div className={styles.titleRow}>
            <h2 id={`${id}-title`} className="text-headline-md">{title}</h2>
            {badge && <span className={styles.badge}>{badge}</span>}
          </div>
          <p>{description}</p>
        </div>
      </header>
      {products.length === 0 ? (
        <p className={catalogStyles.empty}>표시할 상품이 없습니다.</p>
      ) : (
        <div className={catalogStyles.grid}>
          {products.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      )}
    </section>
  );
}
