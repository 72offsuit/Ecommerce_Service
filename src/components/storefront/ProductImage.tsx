"use client";

import Image from "next/image";
import { useState } from "react";
import type { PurchaseProduct } from "@/lib/commerce/types";
import styles from "./catalog.module.css";

export default function ProductImage({ product }: { product: PurchaseProduct }) {
  const [failed, setFailed] = useState(false);

  return (
    <div className={styles.image}>
      {failed ? (
        <p className={styles.imageFallback}>상품 이미지를 불러올 수 없습니다.</p>
      ) : (
        <Image
          src={product.imageUrl}
          alt={product.name}
          fill
          unoptimized
          className={styles.productImage}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
