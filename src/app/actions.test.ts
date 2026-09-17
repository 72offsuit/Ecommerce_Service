// @vitest-environment node

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addItemAction,
  checkoutAction,
  removeItemAction,
  selectUserAction,
  setCouponAction,
  setQuantityAction,
} from "./actions";
import { createCustomer } from "@/lib/server/commerce/customers";
import { getCustomerLifecycle } from "@/lib/server/commerce/customer-lifecycle";
import { getOrderForUser, getStorefrontData } from "@/lib/server/commerce/storefront";
import { listOrders } from "@/lib/server/commerce/orders";
import { withCommerceDatabase } from "@/lib/server/commerce/runtime";
import { SELECTED_USER_COOKIE } from "@/lib/server/commerce/selection";

const cookieStore = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

describe("구매 서버 액션 연결", () => {
  let directory: string;
  let selectedUser: string | undefined;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "commerce-actions-"));
    vi.stubEnv("ECOMMERCE_DB_PATH", join(directory, "commerce.sqlite"));
    selectedUser = undefined;
    cookieStore.get.mockReset().mockImplementation((name) => (
      name === SELECTED_USER_COOKIE && selectedUser ? { value: selectedUser } : undefined
    ));
    cookieStore.set.mockReset().mockImplementation((_name, value) => {
      selectedUser = value;
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it("첫 사용자를 자동 선택하고 선택 변경 후 사용자별 장바구니를 읽는다", async () => {
    const first = getStorefrontData();
    expect(first.initialState.user.id).toBe("test-user-1");
    expect(first.initialState.coupons).toEqual([]);
    for (const user of [...first.users, first.initialState.user]) {
      expect(Object.getPrototypeOf(user)).toBe(Object.prototype);
      expect(Object.keys(user).sort()).toEqual(["id", "name"]);
    }
    expect(getStorefrontData("unknown-cookie").initialState.user.id).toBe("test-user-1");

    expect(await addItemAction("dummyjson-16")).toMatchObject({
      ok: true,
      state: { user: { id: "test-user-1" }, cart: { totalKrw: 6900 } },
    });
    const selection = await selectUserAction("test-user-2");
    expect(selection).toMatchObject({
      ok: true,
      state: { user: { id: "test-user-2" }, coupons: [{ coupon: { id: "fixed-3000" } }, { coupon: { id: "rate-10" } }], cart: { items: [] } },
    });
    if (selection.ok) {
      expect(Object.getPrototypeOf(selection.state.user)).toBe(Object.prototype);
      expect(Object.keys(selection.state.user).sort()).toEqual(["id", "name"]);
    }
    expect(cookieStore.set).toHaveBeenCalledWith(SELECTED_USER_COOKIE, "test-user-2", {
      httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30,
    });
    await addItemAction("dummyjson-19");
    expect(getStorefrontData(selectedUser).initialState.cart.totalKrw).toBe(10900);
    expect(await selectUserAction("test-user-1")).toMatchObject({
      ok: true, state: { cart: { totalKrw: 6900 } },
    });
  });

  it("사용자 전환 없이 추가 고객의 식별자로 반복 구매하고 이력을 집계한다", async () => {
    const customer = withCommerceDatabase((db) => createCustomer(db, {
      id: "user-4",
      name: "추가 고객",
      signupDate: "2026-09-01T00:00:00+09:00",
    }));
    selectedUser = customer.id;

    for (let count = 1; count <= 2; count += 1) {
      const added = await addItemAction("dummyjson-16");
      expect(added).toMatchObject({ ok: true, state: { cart: { totalKrw: 6900 } } });
      if (!added.ok) throw new Error("장바구니에 담지 못했습니다.");
      expect(added.state.user).toEqual({ id: customer.id, name: customer.name });
      const result = await checkoutAction();
      if (!result.ok || !result.order) throw new Error("주문 결과가 없습니다.");
      expect(getOrderForUser(customer.id, result.order.id)).toMatchObject(result.order);
      expect(getOrderForUser("test-user-1", result.order.id)).toBeNull();
      expect(withCommerceDatabase((db) => getCustomerLifecycle(db, customer.id)))
        .toMatchObject({ customerId: customer.customerId, signupDate: customer.signupDate, orderCount: count });
    }

    const lifecycle = withCommerceDatabase((db) => getCustomerLifecycle(db, customer.id));
    expect(lifecycle.firstPurchaseAt).not.toBeNull();
    expect(lifecycle.firstRepurchaseAt).not.toBeNull();
    expect(lifecycle.lastPurchaseAt).toBe(lifecycle.firstRepurchaseAt);
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(withCommerceDatabase((db) => listOrders(db, "test-user-1"))).toEqual([]);
  });

  it("상세 페이지에서 선택한 수량을 합산하고 초과 담기를 거부한다", async () => {
    expect(await addItemAction("dummyjson-16", 98)).toMatchObject({
      ok: true, state: { cart: { totalKrw: 382200 } },
    });
    expect(await addItemAction("dummyjson-16", 2)).toMatchObject({ ok: false });
    expect(getStorefrontData().initialState.cart.items[0].quantity).toBe(98);
    expect(await addItemAction("dummyjson-16", 0)).toMatchObject({ ok: false });
    expect(await addItemAction("dummyjson-16")).toMatchObject({
      ok: true, state: { cart: { totalKrw: 386100 } },
    });
  });

  it("잘못된 선택·입력은 기존 사용자와 저장 상태를 변경하지 않는다", async () => {
    await selectUserAction("test-user-2");
    await addItemAction("dummyjson-16");
    cookieStore.set.mockClear();

    expect(await selectUserAction("missing-user")).toMatchObject({ ok: false });
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(selectedUser).toBe("test-user-2");
    expect(await addItemAction("missing-product")).toMatchObject({ ok: false });
    expect(await setQuantityAction("dummyjson-16", 100)).toMatchObject({ ok: false });
    expect(getStorefrontData(selectedUser).initialState.cart.totalKrw).toBe(6900);
  });

  it("보유 쿠폰을 선택·해제하고 주문 후에도 다시 사용한다", async () => {
    await selectUserAction("test-user-2");
    await addItemAction("dummyjson-16", 8);

    expect(await setCouponAction("fixed-3000")).toMatchObject({
      ok: true,
      state: {
        cart: {
          subtotalKrw: 31200,
          discountKrw: 3000,
          totalKrw: 31200,
          selectedCoupon: { coupon: { id: "fixed-3000" }, applicable: true },
        },
      },
    });
    expect(await setCouponAction(null)).toMatchObject({
      ok: true, state: { cart: { discountKrw: 0, totalKrw: 34200, selectedCoupon: null } },
    });
    expect(await setCouponAction("rate-10")).toMatchObject({
      ok: true, state: { cart: { discountKrw: 3120, totalKrw: 31080 } },
    });

    expect(await checkoutAction()).toMatchObject({
      ok: true,
      state: { coupons: [{ coupon: { id: "fixed-3000" } }, { coupon: { id: "rate-10" } }], cart: { selectedCoupon: null } },
      order: { totalKrw: 31080 },
    });
    await addItemAction("dummyjson-16");
    expect(await setCouponAction("rate-10")).toMatchObject({
      ok: true, state: { cart: { discountKrw: 390, totalKrw: 6510 } },
    });
  });

  it("쿠폰이 없거나 다른 사용자의 쿠폰을 선택하면 상태를 변경하지 않는다", async () => {
    await addItemAction("dummyjson-16");
    expect(await setCouponAction("fixed-3000")).toMatchObject({ ok: false });
    expect(getStorefrontData().initialState.cart).toMatchObject({
      discountKrw: 0, totalKrw: 6900, selectedCoupon: null,
    });
    expect(await setCouponAction("missing-coupon")).toMatchObject({ ok: false });
  });

  it("편집·삭제·주문 결과가 실제 저장 데이터 및 빈 장바구니와 일치한다", async () => {
    await addItemAction("dummyjson-16");
    await addItemAction("dummyjson-19");
    await setQuantityAction("dummyjson-16", 2);
    expect(await removeItemAction("dummyjson-19")).toMatchObject({
      ok: true, state: { cart: { totalKrw: 10800 } },
    });

    const result = await checkoutAction();
    expect(result).toMatchObject({
      ok: true,
      state: { cart: { items: [], totalKrw: 0 } },
      order: { totalKrw: 10800 },
    });
    if (!result.ok || !result.order) {
      throw new Error("주문 결과가 없습니다.");
    }
    const orders = withCommerceDatabase((db) => listOrders(db, "test-user-1"));
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject(result.order);
    expect(result.order).not.toHaveProperty("items");
    expect(await checkoutAction()).toMatchObject({ ok: false });
  });

  it("저장 실패를 일반 오류로 반환하고 기존 장바구니를 보존한다", async () => {
    await addItemAction("dummyjson-16");
    withCommerceDatabase((db) => db.exec(`
      CREATE TRIGGER fail_checkout BEFORE DELETE ON cart_items
      BEGIN SELECT RAISE(ABORT, 'private storage failure'); END;
    `));

    const result = await checkoutAction();
    expect(result).toEqual({
      ok: false,
      message: "요청 결과를 확인하지 못했습니다. 새로고침 후 장바구니를 확인해 주세요.",
    });
    expect(getStorefrontData().initialState.cart.totalKrw).toBe(6900);
    expect(withCommerceDatabase((db) => listOrders(db, "test-user-1"))).toEqual([]);
  });
});
