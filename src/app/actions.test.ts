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
  setQuantityAction,
} from "./actions";
import { getStorefrontData } from "@/lib/server/commerce/storefront";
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
    for (const user of [...first.users, first.initialState.user]) {
      expect(Object.getPrototypeOf(user)).toBe(Object.prototype);
    }
    expect(getStorefrontData("unknown-cookie").initialState.user.id).toBe("test-user-1");

    expect(await addItemAction("dummyjson-16")).toMatchObject({
      ok: true,
      state: { user: { id: "test-user-1" }, cart: { totalKrw: 3900 } },
    });
    const selection = await selectUserAction("test-user-2");
    expect(selection).toMatchObject({
      ok: true,
      state: { user: { id: "test-user-2" }, cart: { items: [] } },
    });
    if (selection.ok) {
      expect(Object.getPrototypeOf(selection.state.user)).toBe(Object.prototype);
    }
    expect(cookieStore.set).toHaveBeenCalledWith(SELECTED_USER_COOKIE, "test-user-2", {
      httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30,
    });
    await addItemAction("dummyjson-19");
    expect(getStorefrontData(selectedUser).initialState.cart.totalKrw).toBe(7900);
    expect(await selectUserAction("test-user-1")).toMatchObject({
      ok: true, state: { cart: { totalKrw: 3900 } },
    });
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
    expect(getStorefrontData(selectedUser).initialState.cart.totalKrw).toBe(3900);
  });

  it("편집·삭제·주문 결과가 실제 저장 데이터 및 빈 장바구니와 일치한다", async () => {
    await addItemAction("dummyjson-16");
    await addItemAction("dummyjson-19");
    await setQuantityAction("dummyjson-16", 2);
    expect(await removeItemAction("dummyjson-19")).toMatchObject({
      ok: true, state: { cart: { totalKrw: 7800 } },
    });

    const result = await checkoutAction();
    expect(result).toMatchObject({
      ok: true,
      state: { cart: { items: [], totalKrw: 0 } },
      order: { totalKrw: 7800 },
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
    expect(getStorefrontData().initialState.cart.totalKrw).toBe(3900);
    expect(withCommerceDatabase((db) => listOrders(db, "test-user-1"))).toEqual([]);
  });
});
