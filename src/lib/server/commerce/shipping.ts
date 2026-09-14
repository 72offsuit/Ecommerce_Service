import type { ShippingPolicy } from "./models.ts";
import { assertAmount } from "./validation.ts";

const DEFAULT_SHIPPING_FEE_KRW = 3000;
const DEFAULT_FREE_SHIPPING_THRESHOLD_KRW = 40000;

function readAmount(name: string, fallback: number): number {
  const value = process.env[name];
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`${name}은 0 이상의 정수여야 합니다.`);
  return assertAmount(Number(value));
}

export function getShippingPolicy(): ShippingPolicy {
  return {
    feeKrw: readAmount("ECOMMERCE_SHIPPING_FEE_KRW", DEFAULT_SHIPPING_FEE_KRW),
    freeShippingThresholdKrw: readAmount(
      "ECOMMERCE_FREE_SHIPPING_THRESHOLD_KRW",
      DEFAULT_FREE_SHIPPING_THRESHOLD_KRW,
    ),
    qualificationBasis: "subtotal_before_discount",
  };
}

export function calculateShipping(subtotalKrw: number, itemCount: number, policy: ShippingPolicy): {
  shippingKrw: number;
  freeShippingRemainingKrw: number;
} {
  assertAmount(subtotalKrw);
  const freeShippingRemainingKrw = policy.feeKrw === 0
    ? 0
    : Math.max(0, policy.freeShippingThresholdKrw - subtotalKrw);
  return {
    shippingKrw: itemCount === 0 || freeShippingRemainingKrw === 0 ? 0 : policy.feeKrw,
    freeShippingRemainingKrw,
  };
}
