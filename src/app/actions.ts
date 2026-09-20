"use server";

import { cookies } from "next/headers";
import type { DatabaseSync } from "node:sqlite";
import type { PurchaseActionResult, PurchaseState, CustomerSummary } from "@/lib/commerce/types";
import { getCouponOption, listCouponsForUser, setCartCoupon } from "@/lib/server/commerce/coupons";
import { CommerceError } from "@/lib/server/commerce/errors";
import {
  recordBestEffort,
  recordBestEffortAsync,
  recordCartChange,
  recordCouponClick,
  recordPageVisit,
  recordPurchase,
  recordSearch,
} from "@/lib/server/commerce/event-tracking";
import {
  addToCart,
  checkout,
  getCartSummary,
  removeFromCart,
  updateCartQuantity,
} from "@/lib/server/commerce/purchase";
import { withCommerceDatabase } from "@/lib/server/commerce/runtime";
import { BROWSER_SESSION_COOKIE, getBrowserCustomer } from "@/lib/server/commerce/selection";

function getPurchaseState(
  db: DatabaseSync,
  user: CustomerSummary,
  cart = getCartSummary(db, user.id),
): PurchaseState {
  return {
    user: { id: user.id, name: user.name },
    coupons: listCouponsForUser(db, user.id).map((coupon) =>
      getCouponOption(coupon, cart.subtotalKrw, cart.items.length > 0)),
    cart,
  };
}

function actionFailure(error: unknown): PurchaseActionResult {
  return {
    ok: false,
    message: error instanceof CommerceError
      ? error.message
      : "요청 결과를 확인하지 못했습니다. 새로고침 후 장바구니를 확인해 주세요.",
  };
}

async function runPurchaseAction(
  run: (db: DatabaseSync, user: CustomerSummary) => PurchaseActionResult,
): Promise<PurchaseActionResult> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(BROWSER_SESSION_COOKIE)?.value;

    return withCommerceDatabase((db) => run(db, getBrowserCustomer(db, token)));
  } catch (error) {
    return actionFailure(error);
  }
}

export async function addItemAction(
  productId: string,
  quantity = 1,
  pageType: "home" | "detail" = "home",
): Promise<PurchaseActionResult> {
  return runPurchaseAction((db, user) => {
    const cart = addToCart(db, user.id, productId, quantity);
    recordBestEffort(() => recordCartChange(db, user.id, "add_to_cart", productId, quantity, pageType === "detail" ? "detail" : "home"));
    return { ok: true, state: getPurchaseState(db, user, cart) };
  });
}

export async function setQuantityAction(
  productId: string,
  quantity: number,
): Promise<PurchaseActionResult> {
  return runPurchaseAction((db, user) => ({
    ok: true,
    state: getPurchaseState(db, user, updateCartQuantity(db, user.id, productId, quantity)),
  }));
}

export async function removeItemAction(productId: string): Promise<PurchaseActionResult> {
  return runPurchaseAction((db, user) => {
    const previous = getCartSummary(db, user.id).items.find((item) => item.productId === productId);
    const cart = removeFromCart(db, user.id, productId);
    if (previous) {
      recordBestEffort(() => recordCartChange(db, user.id, "remove_from_cart", productId, previous.quantity, "cart"));
    }
    return { ok: true, state: getPurchaseState(db, user, cart) };
  });
}

export async function setCouponAction(couponId: string | null): Promise<PurchaseActionResult> {
  return runPurchaseAction((db, user) => {
    setCartCoupon(db, user.id, couponId);
    if (couponId !== null) {
      recordBestEffort(() => recordCouponClick(db, user.id, couponId));
    }
    return { ok: true, state: getPurchaseState(db, user) };
  });
}

export async function checkoutAction(): Promise<PurchaseActionResult> {
  return runPurchaseAction((db, user) => {
    const order = checkout(db, user.id);
    recordBestEffort(() => recordPurchase(db, user.id, order));
    return {
      ok: true,
      state: getPurchaseState(db, user),
      order: { id: order.id, createdAt: order.createdAt, totalKrw: order.totalKrw },
    };
  });
}

export async function recordPageAction(pathname: string): Promise<void> {
  await recordBestEffortAsync(async () => {
    const cookieStore = await cookies();
    const token = cookieStore.get(BROWSER_SESSION_COOKIE)?.value;
    withCommerceDatabase((db) => {
      const user = getBrowserCustomer(db, token);
      recordPageVisit(db, user.id, pathname);
    });
  });
}

export async function recordSearchAction(): Promise<void> {
  await recordBestEffortAsync(async () => {
    const cookieStore = await cookies();
    const token = cookieStore.get(BROWSER_SESSION_COOKIE)?.value;
    withCommerceDatabase((db) => {
      const user = getBrowserCustomer(db, token);
      recordSearch(db, user.id);
    });
  });
}
