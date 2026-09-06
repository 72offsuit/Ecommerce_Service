"use client";

import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from "@/lib/server/commerce/quantity";
import styles from "./controls.module.css";

type Props = {
  label: string;
  quantity: number;
  disabled?: boolean;
  onChange: (quantity: number) => void;
};

export default function QuantityControl({ label, quantity, disabled, onChange }: Props) {
  return (
    <div className={styles.quantity} role="group" aria-label={`${label} 수량`}>
      <button type="button" aria-label={`${label} 수량 줄이기`} disabled={disabled || quantity <= MIN_ITEM_QUANTITY} onClick={() => onChange(quantity - 1)}>−</button>
      <span aria-label={`${quantity}개`}>{quantity}</span>
      <button type="button" aria-label={`${label} 수량 늘리기`} disabled={disabled || quantity >= MAX_ITEM_QUANTITY} onClick={() => onChange(quantity + 1)}>+</button>
    </div>
  );
}
