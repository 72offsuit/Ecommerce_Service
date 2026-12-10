/**
 * 정적 미리보기(GitHub Pages)의 장바구니 계산.
 *
 * 서버 판은 DB 의 장바구니를 `getCartSummary` 가 계산한다. 정적 판에는 서버가 없으므로 브라우저 안에서 같은 모양
 * (`PurchaseState`)을 만든다. 범위는 「담기 · 수량 · 빼기」뿐이다 — 쿠폰 · 주문은 서버 판에서만 동작한다.
 *
 * 배송비 규칙은 `lib/server/commerce/shipping.ts` 의 `calculateShipping` 과 같아야 한다. 그 모듈은 DB 모듈을 끌고
 * 들어와 브라우저 번들에 넣지 않으려고 세 줄을 여기 다시 적었고, 두 계산이 같은지는 `cart.test.ts` 가 대조한다.
 */
import type { PurchaseActionResult, PurchaseProduct, PurchaseState } from "@/lib/commerce/types";
import type { ShippingPolicy } from "@/lib/server/commerce/models";
import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from "@/lib/server/commerce/quantity";

export const STATIC_PREVIEW_USER = { id: "static-preview", name: "둘러보는 손님" } as const;

export const SERVER_ONLY_MESSAGE =
  "정적 미리보기에서는 주문과 쿠폰이 동작하지 않습니다. 서버로 띄운 쇼핑몰에서만 동작합니다.";

/** 장바구니 줄: 상품 ID → 수량. 담은 순서를 지킨다(Map 의 삽입 순서). */
export type CartLines = ReadonlyMap<string, number>;

export function staticShipping(subtotalKrw: number, itemCount: number, policy: ShippingPolicy) {
  const freeShippingRemainingKrw = policy.feeKrw === 0
    ? 0
    : Math.max(0, policy.freeShippingThresholdKrw - subtotalKrw);
  return {
    shippingKrw: itemCount === 0 || freeShippingRemainingKrw === 0 ? 0 : policy.feeKrw,
    freeShippingRemainingKrw,
  };
}

export function buildState(
  products: readonly PurchaseProduct[],
  policy: ShippingPolicy,
  lines: CartLines,
): PurchaseState {
  const byId = new Map(products.map((product) => [product.id, product]));
  const items = [...lines].flatMap(([productId, quantity]) => {
    const product = byId.get(productId);
    return product
      ? [{
          productId,
          name: product.name,
          unitPriceKrw: product.priceKrw,
          quantity,
          lineTotalKrw: product.priceKrw * quantity,
          activeStatus: true,
        }]
      : [];
  });
  const subtotalKrw = items.reduce((sum, item) => sum + item.lineTotalKrw, 0);
  const { shippingKrw, freeShippingRemainingKrw } = staticShipping(subtotalKrw, items.length, policy);

  return {
    user: { ...STATIC_PREVIEW_USER },
    coupons: [],
    cart: {
      items,
      subtotalKrw,
      discountKrw: 0,
      shippingKrw,
      shippingPolicy: policy,
      freeShippingRemainingKrw,
      totalKrw: subtotalKrw + shippingKrw,
      selectedCoupon: null,
    },
  };
}

type Change = { lines: CartLines; result: PurchaseActionResult };

function failure(lines: CartLines, message: string): Change {
  return { lines, result: { ok: false, message } };
}

function quantityError(quantity: number): string | null {
  if (!Number.isInteger(quantity) || quantity < MIN_ITEM_QUANTITY) {
    return `수량은 ${MIN_ITEM_QUANTITY}개 이상이어야 합니다.`;
  }
  if (quantity > MAX_ITEM_QUANTITY) {
    return `한 상품은 ${MAX_ITEM_QUANTITY}개까지 담을 수 있습니다.`;
  }
  return null;
}

/** 줄을 바꾼 새 Map 과 화면에 돌려줄 결과를 함께 낸다. 실패하면 줄은 그대로다. */
export function changeCart(
  products: readonly PurchaseProduct[],
  policy: ShippingPolicy,
  lines: CartLines,
  change:
    | { kind: "add"; productId: string; quantity: number }
    | { kind: "set"; productId: string; quantity: number }
    | { kind: "remove"; productId: string },
): Change {
  if (!products.some(({ id }) => id === change.productId)) {
    return failure(lines, "상품을 찾을 수 없습니다.");
  }

  const next = new Map(lines);
  if (change.kind === "remove") {
    next.delete(change.productId);
  } else {
    const quantity = change.kind === "add"
      ? (lines.get(change.productId) ?? 0) + change.quantity
      : change.quantity;
    const error = quantityError(change.kind === "add" ? change.quantity : quantity) ?? quantityError(quantity);
    if (error) return failure(lines, error);
    next.set(change.productId, quantity);
  }

  return { lines: next, result: { ok: true, state: buildState(products, policy, next) } };
}
