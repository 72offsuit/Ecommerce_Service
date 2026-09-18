"use server";

import { cookies } from "next/headers";
import type { DatabaseSync } from "node:sqlite";
import type { PurchaseActionResult, PurchaseState, CustomerSummary } from "@/lib/commerce/types";
import { getCouponOption, listCouponsForUser, setCartCoupon } from "@/lib/server/commerce/coupons";
import { CommerceError } from "@/lib/server/commerce/errors";
import {
  addToCart,
  checkout,
  getCartSummary,
  removeFromCart,
  updateCartQuantity,
} from "@/lib/server/commerce/purchase";
import { withCommerceDatabase } from "@/lib/server/commerce/runtime";
import { getSelectedUser, SELECTED_USER_COOKIE } from "@/lib/server/commerce/selection";
import { assertUser } from "@/lib/server/commerce/validation";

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
    const userId = cookieStore.get(SELECTED_USER_COOKIE)?.value;

    return withCommerceDatabase((db) => run(db, getSelectedUser(db, userId)));
  } catch (error) {
    return actionFailure(error);
  }
}

export async function selectUserAction(userId: string): Promise<PurchaseActionResult> {
  try {
    const cookieStore = await cookies();
    const state = withCommerceDatabase((db) => {
      const user = assertUser(db, userId);
      return getPurchaseState(db, user);
    });

    cookieStore.set(SELECTED_USER_COOKIE, state.user.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });

    return { ok: true, state };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function addItemAction(productId: string, quantity = 1): Promise<PurchaseActionResult> {
  return runPurchaseAction((db, user) => ({
    ok: true,
    state: getPurchaseState(db, user, addToCart(db, user.id, productId, quantity)),
  }));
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
  return runPurchaseAction((db, user) => ({
    ok: true,
    state: getPurchaseState(db, user, removeFromCart(db, user.id, productId)),
  }));
}

export async function setCouponAction(couponId: string | null): Promise<PurchaseActionResult> {
  return runPurchaseAction((db, user) => {
    setCartCoupon(db, user.id, couponId);
    return { ok: true, state: getPurchaseState(db, user) };
  });
}

export async function checkoutAction(): Promise<PurchaseActionResult> {
  return runPurchaseAction((db, user) => {
    const { id, createdAt, totalKrw } = checkout(db, user.id);

    return {
      ok: true,
      state: getPurchaseState(db, user),
      order: { id, createdAt, totalKrw },
    };
  });
}
