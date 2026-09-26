// @vitest-environment node

import { mkdtempSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addItemAction,
  checkoutAction,
  removeItemAction,
  setCouponAction,
  setQuantityAction,
} from "./actions";
import { createBrowserSession } from "@/lib/server/commerce/browser-session";
import { getCustomerLifecycle } from "@/lib/server/commerce/customer-lifecycle";
import { getOrderForUser, getStorefrontData } from "@/lib/server/commerce/storefront";
import { listEventRecords } from "@/lib/server/commerce/event-log";
import { listOrders } from "@/lib/server/commerce/orders";
import { withCommerceDatabase } from "@/lib/server/commerce/runtime";
import { BROWSER_SESSION_COOKIE } from "@/lib/server/commerce/selection";

const cookieStore = vi.hoisted(() => ({ get: vi.fn() }));
const tokenA = "a".repeat(43);
const tokenB = "b".repeat(43);

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

describe("구매 서버 액션 연결", () => {
  let directory: string;
  let selectedToken: string | undefined;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "commerce-actions-"));
    vi.stubEnv("ECOMMERCE_DB_PATH", join(directory, "commerce.sqlite"));
    withCommerceDatabase((db) => {
      for (const [token, userId] of [[tokenA, "test-user-1"], [tokenB, "test-user-2"]]) {
        db.prepare("INSERT INTO browser_sessions (token_hash, user_id) VALUES (?, ?)")
          .run(createHash("sha256").update(token).digest("hex"), userId);
      }
    });
    selectedToken = tokenA;
    cookieStore.get.mockReset().mockImplementation((name) => (
      name === BROWSER_SESSION_COOKIE && selectedToken ? { value: selectedToken } : undefined
    ));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it("상품 목록 담기를 list 이벤트로 저장한다", async () => {
    expect(await addItemAction("dummyjson-16", 1, "list")).toMatchObject({ ok: true });
    const addEvent = withCommerceDatabase((db) => listEventRecords(db)
      .find((record) => record.event_type === "add_to_cart"));
    expect(addEvent).toMatchObject({ event_type: "add_to_cart", page_type: "list" });
  });

  it("세션별 고객과 장바구니를 조회한다", async () => {
    const first = getStorefrontData(tokenA);
    expect(first.initialState.user.id).toBe("test-user-1");
    expect(first.initialState.coupons).toEqual([]);
    expect(Object.getPrototypeOf(first.initialState.user)).toBe(Object.prototype);
    expect(Object.keys(first.initialState.user).sort()).toEqual(["id", "name"]);

    expect(await addItemAction("dummyjson-16")).toMatchObject({
      ok: true,
      state: { user: { id: "test-user-1" }, cart: { totalKrw: 6900 } },
    });
    selectedToken = tokenB;
    await addItemAction("dummyjson-19");
    expect(getStorefrontData(tokenB).initialState.cart.totalKrw).toBe(10900);
    expect(getStorefrontData(tokenA).initialState.cart.totalKrw).toBe(6900);
  });

  it("사용자 전환 없이 추가 고객의 식별자로 반복 구매하고 이력을 집계한다", async () => {
    const { token, customer } = withCommerceDatabase(createBrowserSession);
    selectedToken = token;

    for (let count = 1; count <= 2; count += 1) {
      const added = await addItemAction("dummyjson-16");
      expect(added).toMatchObject({ ok: true, state: { cart: { totalKrw: 6900 } } });
      if (!added.ok) throw new Error("장바구니에 담지 못했습니다.");
      expect(added.state.user).toEqual({ id: customer.id, name: customer.name });
      const result = await checkoutAction();
      if (!result.ok || !result.order) throw new Error("주문 결과가 없습니다.");
      expect(getOrderForUser(token, result.order.id)).toMatchObject(result.order);
      expect(getOrderForUser(tokenA, result.order.id)).toBeNull();
      expect(withCommerceDatabase((db) => getCustomerLifecycle(db, customer.id)))
        .toMatchObject({ customerId: customer.customerId, signupDate: customer.signupDate, orderCount: count });
    }

    const lifecycle = withCommerceDatabase((db) => getCustomerLifecycle(db, customer.id));
    expect(lifecycle.firstPurchaseAt).not.toBeNull();
    expect(lifecycle.firstRepurchaseAt).not.toBeNull();
    expect(lifecycle.lastPurchaseAt).toBe(lifecycle.firstRepurchaseAt);
    expect(withCommerceDatabase((db) => listOrders(db, "test-user-1"))).toEqual([]);
  });

  it("상세 페이지에서 선택한 수량을 합산하고 초과 담기를 거부한다", async () => {
    expect(await addItemAction("dummyjson-16", 98)).toMatchObject({
      ok: true, state: { cart: { totalKrw: 382200 } },
    });
    expect(await addItemAction("dummyjson-16", 2)).toMatchObject({ ok: false });
    expect(getStorefrontData(tokenA).initialState.cart.items[0].quantity).toBe(98);
    expect(await addItemAction("dummyjson-16", 0)).toMatchObject({ ok: false });
    expect(await addItemAction("dummyjson-16")).toMatchObject({
      ok: true, state: { cart: { totalKrw: 386100 } },
    });
  });

  it("무효 세션과 잘못된 입력은 기존 고객 저장 상태를 변경하지 않는다", async () => {
    selectedToken = tokenB;
    await addItemAction("dummyjson-16");
    selectedToken = "test-user-1";
    expect(await addItemAction("dummyjson-19")).toMatchObject({ ok: false });
    selectedToken = tokenB;
    expect(await addItemAction("missing-product")).toMatchObject({ ok: false });
    expect(await setQuantityAction("dummyjson-16", 100)).toMatchObject({ ok: false });
    expect(getStorefrontData(tokenB).initialState.cart.totalKrw).toBe(6900);
  });

  it("보유 쿠폰을 선택·해제하고 주문 후에도 다시 사용한다", async () => {
    selectedToken = tokenB;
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
    expect(getStorefrontData(tokenA).initialState.cart).toMatchObject({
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

  it("이벤트 기록 실패 후에도 주문과 장바구니 결과를 보존한다", async () => {
    await addItemAction("dummyjson-16");
    withCommerceDatabase((db) => db.exec(`
      CREATE TRIGGER block_event_insert BEFORE INSERT ON event_records
      BEGIN SELECT RAISE(ABORT, 'event unavailable'); END;
    `));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await checkoutAction();
      expect(result).toMatchObject({ ok: true, state: { cart: { items: [] } } });
      expect(withCommerceDatabase((db) => listOrders(db, "test-user-1"))).toHaveLength(1);
      expect(withCommerceDatabase((db) => db.prepare("SELECT COUNT(*) AS count FROM event_records WHERE json_extract(payload_json, '$.event_type') = 'purchase'").get()))
        .toEqual({ count: 0 });
      expect(errorLog).toHaveBeenCalledOnce();
    } finally {
      errorLog.mockRestore();
    }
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
    expect(getStorefrontData(tokenA).initialState.cart.totalKrw).toBe(6900);
    expect(withCommerceDatabase((db) => listOrders(db, "test-user-1"))).toEqual([]);
  });
});
