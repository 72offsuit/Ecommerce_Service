import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CouponOption, PurchaseActionResult, PurchaseActions, PurchaseState } from "@/lib/commerce/types";
import StorefrontProvider, { useStorefront } from "./StorefrontProvider";

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  pathname: "/",
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigation.push, replace: navigation.replace }),
  usePathname: () => navigation.pathname,
}));

const users = [{ id: "a", name: "사용자 A" }, { id: "b", name: "사용자 B" }];
const coupons: CouponOption[] = [
  {
    coupon: {
      id: "fixed-3000", name: "3,000원 할인 쿠폰", kind: "fixed", amountKrw: 3000,
      minimumOrderAmountKrw: 0, validFrom: null, validTo: null,
    },
    applicable: true,
  },
];

function stateWith(quantity = 2, user = users[0]): PurchaseState {
  return {
    user,
    coupons,
    cart: {
      items: quantity ? [{ productId: "apple", name: "국내산 사과", unitPriceKrw: 6900, quantity, lineTotalKrw: 6900 * quantity, activeStatus: true }] : [],
      subtotalKrw: 6900 * quantity,
      discountKrw: 0,
      shippingKrw: quantity === 0 || 6900 * quantity >= 40000 ? 0 : 3000,
      shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 40000, qualificationBasis: "subtotal_before_discount" },
      freeShippingRemainingKrw: Math.max(0, 40000 - 6900 * quantity),
      totalKrw: 6900 * quantity + (quantity === 0 || 6900 * quantity >= 40000 ? 0 : 3000),
      selectedCoupon: null,
    },
  };
}

function stateWithCoupon(): PurchaseState {
  const state = stateWith();
  return {
    ...state,
    cart: {
      ...state.cart,
      discountKrw: 3000,
      totalKrw: state.cart.totalKrw - 3000,
      selectedCoupon: coupons[0],
    },
  };
}

function makeActions(): PurchaseActions {
  return {
    selectUser: vi.fn().mockResolvedValue({ ok: true, state: stateWith(1, users[1]) }),
    addItem: vi.fn().mockResolvedValue({ ok: true, state: stateWith(3) }),
    setQuantity: vi.fn().mockResolvedValue({ ok: true, state: stateWith(5) }),
    removeItem: vi.fn().mockResolvedValue({ ok: true, state: stateWith(0) }),
    setCoupon: vi.fn().mockResolvedValue({ ok: true, state: stateWithCoupon() }),
    checkout: vi.fn().mockResolvedValue({ ok: true, state: stateWith(0), order: { id: "saved-order/123", createdAt: "2026-09-06T03:00:00.000Z", totalKrw: 13800 } }),
  };
}

function deferred() {
  let resolve!: (value: PurchaseActionResult) => void;
  const promise = new Promise<PurchaseActionResult>((done) => { resolve = done; });
  return { promise, resolve };
}

function Consumer() {
  const commerce = useStorefront();
  return (
    <>
      <output aria-label="구매 상태">{JSON.stringify(commerce.state)}</output>
      <output aria-label="입력 잠금">{commerce.interactionLocked ? "잠김" : "해제"}</output>
      {commerce.error ? <p role="alert">{commerce.error}</p> : null}
      {commerce.notice ? <p role="status">{commerce.notice}</p> : null}
      <button onClick={() => { void commerce.addItem("apple"); }}>1개 담기</button>
      <button onClick={() => { void commerce.addItem("apple", 4); }}>4개 담기</button>
      <button onClick={() => { void commerce.setQuantity("apple", 5); }}>5개로 변경</button>
      <button onClick={() => { void commerce.removeItem("apple"); }}>상품 삭제</button>
      <button onClick={() => { void commerce.setCoupon("fixed-3000"); }}>쿠폰 적용</button>
      <button onClick={() => { void commerce.placeOrder(); }}>주문</button>
      <button onClick={() => { void commerce.selectUser("b"); }}>사용자 B 선택</button>
    </>
  );
}

function setup(actions = makeActions()) {
  render(<StorefrontProvider users={users} initialState={stateWith()} actions={actions}><Consumer /></StorefrontProvider>);
  return { actions, user: userEvent.setup() };
}

function expectState(expected: PurchaseState) {
  expect(JSON.parse(screen.getByLabelText("구매 상태").textContent ?? "null")).toEqual(expected);
}

beforeEach(() => {
  vi.clearAllMocks();
  navigation.pathname = "/";
});

describe("StorefrontProvider", () => {
  it("생략한 담기 수량은 1개, 지정한 담기 수량은 그대로 서버에 전달한다", async () => {
    const { user, actions } = setup();
    await user.click(screen.getByRole("button", { name: "1개 담기" }));
    expect(actions.addItem).toHaveBeenLastCalledWith("apple", 1);
    expectState(stateWith(3));
    expect(screen.getByText("상품을 장바구니에 담았습니다.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "4개 담기" }));
    expect(actions.addItem).toHaveBeenLastCalledWith("apple", 4);
  });

  it("같은 렌더 시점의 반복 요청과 다른 구매 요청을 즉시 막고 처리 상태를 표시한다", async () => {
    const pending = deferred();
    const actions = makeActions();
    vi.mocked(actions.addItem).mockReturnValue(pending.promise);
    setup(actions);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "1개 담기" }));
      fireEvent.click(screen.getByRole("button", { name: "1개 담기" }));
      fireEvent.click(screen.getByRole("button", { name: "5개로 변경" }));
      fireEvent.click(screen.getByRole("button", { name: "상품 삭제" }));
      fireEvent.click(screen.getByRole("button", { name: "쿠폰 적용" }));
      fireEvent.click(screen.getByRole("button", { name: "주문" }));
      fireEvent.click(screen.getByRole("button", { name: "사용자 B 선택" }));
    });
    expect(actions.addItem).toHaveBeenCalledTimes(1);
    expect(actions.setQuantity).not.toHaveBeenCalled();
    expect(actions.removeItem).not.toHaveBeenCalled();
    expect(actions.setCoupon).not.toHaveBeenCalled();
    expect(actions.checkout).not.toHaveBeenCalled();
    expect(actions.selectUser).not.toHaveBeenCalled();
    expect(screen.getByLabelText("입력 잠금")).toHaveTextContent("잠김");
    expectState(stateWith());
    await act(async () => pending.resolve({ ok: true, state: stateWith(3) }));
    expect(screen.getByLabelText("입력 잠금")).toHaveTextContent("해제");
    expectState(stateWith(3));
  });

  it("수량 변경과 삭제의 서버 결과로 상태를 교체한다", async () => {
    const { user, actions } = setup();
    await user.click(screen.getByRole("button", { name: "5개로 변경" }));
    expect(actions.setQuantity).toHaveBeenCalledWith("apple", 5);
    expectState(stateWith(5));
    await user.click(screen.getByRole("button", { name: "상품 삭제" }));
    expect(actions.removeItem).toHaveBeenCalledWith("apple");
    expectState(stateWith(0));
  });

  it("쿠폰 선택 결과로 금액과 선택 상태를 교체한다", async () => {
    const { user, actions } = setup();
    await user.click(screen.getByRole("button", { name: "쿠폰 적용" }));
    expect(actions.setCoupon).toHaveBeenCalledWith("fixed-3000");
    expectState(stateWithCoupon());
  });

  it("서버가 주문을 거부하면 장바구니를 유지하고 오류를 표시하며 이동하지 않는다", async () => {
    const actions = makeActions();
    vi.mocked(actions.checkout).mockResolvedValue({ ok: false, message: "주문을 저장하지 못했습니다." });
    const { user } = setup(actions);
    await user.click(screen.getByRole("button", { name: "주문" }));
    expectState(stateWith());
    expect(screen.getByRole("alert")).toHaveTextContent("주문을 저장하지 못했습니다.");
    expect(screen.getByLabelText("입력 잠금")).toHaveTextContent("해제");
    expect(navigation.push).not.toHaveBeenCalled();
    expect(navigation.replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "1개 담기" }));
    expect(actions.addItem).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expectState(stateWith(3));
  });

  it("통신 예외에서는 장바구니를 유지하고 새로고침 확인을 안내한다", async () => {
    const actions = makeActions();
    vi.mocked(actions.checkout).mockRejectedValue(new Error("connection lost"));
    const { user } = setup(actions);
    await user.click(screen.getByRole("button", { name: "주문" }));
    expectState(stateWith());
    expect(screen.getByRole("alert")).toHaveTextContent("처리 결과를 확인하지 못했습니다. 새로고침하여 장바구니를 확인한 뒤 다시 시도해 주세요.");
    expect(screen.getByLabelText("입력 잠금")).toHaveTextContent("해제");
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("주문 성공 시 서버 장바구니와 실제 주문번호를 사용해 완료 페이지로 이동한다", async () => {
    const { user, actions } = setup();
    await user.click(screen.getByRole("button", { name: "주문" }));
    expect(actions.checkout).toHaveBeenCalledTimes(1);
    expectState(stateWith(0));
    expect(navigation.push).toHaveBeenCalledWith("/orders/saved-order%2F123");
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("주문 완료 페이지에서 사용자 변경에 성공하면 새 상태를 적용하고 홈으로 대체 이동한다", async () => {
    navigation.pathname = "/orders/old-order";
    const pending = deferred();
    const actions = makeActions();
    vi.mocked(actions.selectUser).mockReturnValue(pending.promise);
    const { user } = setup(actions);
    await user.click(screen.getByRole("button", { name: "사용자 B 선택" }));
    expect(actions.selectUser).toHaveBeenCalledWith("b");
    expect(screen.getByLabelText("입력 잠금")).toHaveTextContent("잠김");
    expectState(stateWith());
    expect(navigation.replace).not.toHaveBeenCalled();
    await act(async () => pending.resolve({ ok: true, state: stateWith(1, users[1]) }));
    expectState(stateWith(1, users[1]));
    expect(screen.getByLabelText("입력 잠금")).toHaveTextContent("해제");
    expect(navigation.replace).toHaveBeenCalledWith("/");
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("사용자 변경 실패 시 기존 사용자를 유지하고 주문 완료 페이지를 벗어나지 않는다", async () => {
    navigation.pathname = "/orders/old-order";
    const actions = makeActions();
    vi.mocked(actions.selectUser).mockResolvedValue({ ok: false, message: "사용자를 선택하지 못했습니다." });
    const { user } = setup(actions);
    await user.click(screen.getByRole("button", { name: "사용자 B 선택" }));
    expectState(stateWith());
    expect(screen.getByRole("alert")).toHaveTextContent("사용자를 선택하지 못했습니다.");
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("장바구니에서 사용자 변경은 현재 페이지를 유지하고 이전 성공 안내를 지운다", async () => {
    navigation.pathname = "/cart";
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "1개 담기" }));
    expect(screen.getByText("상품을 장바구니에 담았습니다.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "사용자 B 선택" }));
    expectState(stateWith(1, users[1]));
    expect(screen.queryByText("상품을 장바구니에 담았습니다.")).not.toBeInTheDocument();
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();
  });
});
