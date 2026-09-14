import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PurchaseState } from "@/lib/commerce/types";
import type { Order } from "@/lib/server/commerce/models";
import CartPage from "./CartPage";
import CheckoutPage from "./CheckoutPage";
import OrderComplete from "./OrderComplete";
import PurchaseSteps from "./PurchaseSteps";
import { useStorefront } from "./StorefrontProvider";

vi.mock("./StorefrontProvider", () => ({ useStorefront: vi.fn() }));

const users = [{ id: "a", name: "사용자 A" }, { id: "b", name: "사용자 B" }];
const productName = "국내산 사과 1kg";
const fixedCoupon = { id: "coupon-fixed-3000", name: "3천원 할인 쿠폰", kind: "fixed" as const, amountKrw: 3000, minimumOrderAmountKrw: 0, validFrom: null, validTo: null };
const rateCoupon = { id: "coupon-rate-10", name: "10% 할인 쿠폰", kind: "rate" as const, rateBps: 1000, minimumOrderAmountKrw: 0, validFrom: null, validTo: null };
const order = {
  id: "order-saved-123",
  userId: "a",
  createdAt: "2026-09-06T03:00:00.000Z",
  subtotalKrw: 12000,
  discountKrw: 3000,
  shippingKrw: 0,
  shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 10000, qualificationBasis: "subtotal_before_discount" },
  totalKrw: 9000,
  coupon: { ...fixedCoupon, qualificationBasis: "subtotal_before_discount" },
  items: [{ productId: "apple", name: "주문 당시 사과", unitPriceKrw: 6000, quantity: 2 }],
} satisfies Order;

function makeState(quantity = 2, activeStatus = true): PurchaseState {
  return {
    user: users[0],
    cart: {
      items: quantity ? [{ productId: "apple", name: productName, unitPriceKrw: 6900, quantity, lineTotalKrw: 6900 * quantity, activeStatus }] : [],
      subtotalKrw: 6900 * quantity,
      discountKrw: 0,
      shippingKrw: quantity === 0 || 6900 * quantity >= 40000 ? 0 : 3000,
      shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 40000, qualificationBasis: "subtotal_before_discount" },
      freeShippingRemainingKrw: quantity === 0 ? 40000 : Math.max(0, 40000 - 6900 * quantity),
      totalKrw: 6900 * quantity + (quantity === 0 || 6900 * quantity >= 40000 ? 0 : 3000),
      selectedCoupon: null,
    },
    coupons: [],
  };
}

function makeDiscountedState(): PurchaseState {
  const state = makeState();
  return {
    ...state,
    user: users[1],
    coupons: [
      { coupon: fixedCoupon, applicable: true },
      { coupon: rateCoupon, applicable: true },
    ],
    cart: {
      ...state.cart,
      discountKrw: 3000,
      totalKrw: 13800,
      selectedCoupon: { coupon: fixedCoupon, applicable: true },
    },
  };
}

function setContext(overrides: Partial<ReturnType<typeof useStorefront>> = {}) {
  const value: ReturnType<typeof useStorefront> = {
    users,
    state: makeState(),
    interactionLocked: false,
    error: undefined,
    notice: undefined,
    selectUser: vi.fn().mockResolvedValue(undefined),
    addItem: vi.fn().mockResolvedValue(undefined),
    setQuantity: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
    setCoupon: vi.fn().mockResolvedValue(undefined),
    placeOrder: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  vi.mocked(useStorefront).mockReturnValue(value);
  return value;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("장바구니 페이지", () => {
  it("상품 상세 및 주문 확인으로 이동하며 수량 변경과 삭제만 수행한다", async () => {
    const context = setContext();
    const user = userEvent.setup();
    render(<CartPage />);
    expect(screen.getByRole("heading", { level: 1, name: "장바구니" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: productName })).toHaveAttribute("href", "/products/apple");
    expect(screen.getByRole("link", { name: "주문 확인하기" })).toHaveAttribute("href", "/checkout");
    expect(screen.queryByRole("button", { name: "모의 주문하기" })).not.toBeInTheDocument();
    const item = screen.getByRole("article", { name: `${productName} 장바구니` });
    expect(within(item).getByText("13,800원")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `${productName} 수량 늘리기` }));
    expect(context.setQuantity).toHaveBeenLastCalledWith("apple", 3);
    await user.click(screen.getByRole("button", { name: `${productName} 수량 줄이기` }));
    expect(context.setQuantity).toHaveBeenLastCalledWith("apple", 1);
    await user.click(screen.getByRole("button", { name: `${productName} 삭제` }));
    expect(context.removeItem).toHaveBeenCalledWith("apple");
    expect(context.placeOrder).not.toHaveBeenCalled();
  });

  it("수량 경계만 native disabled로 표시하고 요청 잠금 중 DOM을 유지한다", () => {
    setContext({ state: makeState(1) });
    const { rerender } = render(<CartPage />);
    expect(screen.getByRole("button", { name: `${productName} 수량 줄이기` })).toBeDisabled();
    setContext({ state: makeState(99) });
    rerender(<CartPage />);
    expect(screen.getByRole("button", { name: `${productName} 수량 늘리기` })).toBeDisabled();
    setContext({ interactionLocked: true });
    rerender(<CartPage />);
    for (const button of screen.getAllByRole("button")) {
      expect(button).not.toBeDisabled();
      expect(button).toHaveAttribute("aria-disabled", "true");
    }
    expect(screen.getByRole("link", { name: "주문 확인하기" })).toHaveAttribute("href", "/checkout");
    expect(screen.getByRole("link", { name: "주문 확인하기" })).toHaveAttribute("aria-disabled", "true");
  });

  it("빈 장바구니에서는 주문 진행 없이 상품 목록을 안내한다", () => {
    setContext({ state: makeState(0) });
    render(<CartPage />);
    expect(screen.getByText("장바구니가 비어 있습니다.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "상품 둘러보기" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "주문 확인하기" })).not.toBeInTheDocument();
  });

  it("빈 장바구니에서 사용자 전환 중 상품 링크의 DOM을 유지하고 이동을 막는다", () => {
    setContext({ state: makeState(0), interactionLocked: true });
    render(<CartPage />);
    const link = screen.getByRole("link", { name: "상품 둘러보기" });
    expect(link).toHaveAttribute("href", "/");
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(fireEvent.click(link)).toBe(false);
  });

  it("요청 잠금 중에도 이전 사용자의 상품과 금액을 그대로 표시한다", () => {
    setContext({ interactionLocked: true });
    render(<CartPage />);
    expect(screen.getByText(productName)).toBeInTheDocument();
    expect(screen.getAllByText("13,800원").length).toBeGreaterThan(0);
    expect(screen.getByText("사용자 A님의 장바구니")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "주문 확인하기" })).toBeInTheDocument();
  });

  it("쿠폰 할인을 반영한 최종 결제 금액을 표시한다", () => {
    setContext({ state: makeDiscountedState() });
    render(<CartPage />);
    const summary = screen.getByRole("complementary", { name: "장바구니 금액 요약" });
    expect(within(summary).getByText("-3,000원")).toBeInTheDocument();
    expect(within(summary).getAllByText("13,800원")).toHaveLength(2);
    expect(within(summary).getByText("3,000원")).toBeInTheDocument();
    expect(within(summary).getByText("최종 결제 금액")).toBeInTheDocument();
  });

  it("무료배송 부족액을 안내하고 충족 후에는 무료 표시를 한다", () => {
    setContext();
    const { rerender } = render(<CartPage />);
    const paidSummary = screen.getByRole("complementary", { name: "장바구니 금액 요약" });
    expect(within(paidSummary).getByText("무료배송까지 26,200원 더 담아 주세요.")).toBeInTheDocument();
    expect(within(paidSummary).getByText("3,000원")).toBeInTheDocument();
    expect(within(paidSummary).queryByText("(무료)")).not.toBeInTheDocument();

    setContext({ state: makeState(6) });
    rerender(<CartPage />);
    const freeSummary = screen.getByRole("complementary", { name: "장바구니 금액 요약" });
    expect(within(freeSummary).getByText("무료배송 조건을 충족했습니다.")).toBeInTheDocument();
    expect(within(freeSummary).getByText("(무료)")).toBeInTheDocument();
  });

  it("판매중단 상품은 상세와 수량 변경을 숨기고 삭제만 허용하며 주문 이동을 막는다", async () => {
    const context = setContext({ state: makeState(2, false) });
    const user = userEvent.setup();
    render(<CartPage />);

    expect(screen.queryByRole("link", { name: productName })).not.toBeInTheDocument();
    expect(screen.getByText("판매중단 · 삭제만 가능합니다.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `${productName} 수량 늘리기` })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "주문 확인하기" })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("button", { name: `${productName} 삭제` }));
    expect(context.removeItem).toHaveBeenCalledExactlyOnceWith("apple");
  });
});

describe("주문 확인 페이지", () => {
  it("주문 상품과 사용자, 유료 배송 및 모의 결제를 확인한 뒤 주문한다", async () => {
    const context = setContext();
    const user = userEvent.setup();
    render(<CheckoutPage />);
    expect(screen.getByRole("heading", { level: 1, name: "주문 확인" })).toBeInTheDocument();
    expect(screen.getByText("사용자 A")).toBeInTheDocument();
    expect(screen.getByText("할인 전 상품 금액 40,000원 이상 무료배송")).toBeInTheDocument();
    expect(screen.getByText("모의 주문으로 배송지를 입력하지 않습니다.")).toBeInTheDocument();
    expect(screen.getByText("모의 결제 · 실제 결제가 이루어지지 않습니다.")).toBeInTheDocument();
    expect(screen.getByText("사용 가능한 쿠폰이 없습니다.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "장바구니 수정하기" })).toHaveAttribute("href", "/cart");
    expect(screen.queryByRole("button", { name: `${productName} 수량 늘리기` })).not.toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: `${productName} 주문 상품` })).getByText("2개")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "모의 주문하기" }));
    expect(context.placeOrder).toHaveBeenCalledTimes(1);
  });

  it("주문 중 클릭한 버튼만 진행 상태를 표시하고 다른 컨트롤 DOM을 유지한다", async () => {
    let resolve!: () => void;
    const request = new Promise<void>((done) => { resolve = done; });
    const context = setContext({ state: makeDiscountedState(), placeOrder: vi.fn().mockReturnValue(request) });
    const { rerender } = render(<CheckoutPage />);
    const orderButton = screen.getByRole("button", { name: "모의 주문하기" });
    const editLink = screen.getByRole("link", { name: "장바구니 수정하기" });

    fireEvent.click(orderButton);
    expect(orderButton).toHaveAttribute("aria-busy", "true");
    expect(editLink).toHaveAttribute("href", "/cart");

    setContext({ state: makeDiscountedState(), interactionLocked: true, placeOrder: context.placeOrder });
    rerender(<CheckoutPage />);
    expect(screen.getByRole("button", { name: "모의 주문하기" })).toBe(orderButton);
    expect(screen.getByRole("link", { name: "장바구니 수정하기" })).toBe(editLink);
    expect(editLink).toHaveAttribute("aria-disabled", "true");
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).not.toBeDisabled();
      expect(radio).toHaveAttribute("aria-disabled", "true");
    }

    await act(async () => resolve());
  });

  it("보유 쿠폰을 라디오 그룹으로 선택하거나 해제하고 서버가 계산한 금액을 표시한다", async () => {
    const context = setContext({ state: makeDiscountedState() });
    const user = userEvent.setup();
    render(<CheckoutPage />);

    const couponGroup = screen.getByRole("group", { name: "사용할 쿠폰 선택" });
    const noCoupon = within(couponGroup).getByRole("radio", { name: "쿠폰 사용 안 함" });
    const fixed = within(couponGroup).getByRole("radio", { name: "3천원 할인 쿠폰, 3,000원 할인" });
    const rate = within(couponGroup).getByRole("radio", { name: "10% 할인 쿠폰, 10% 할인" });
    expect(fixed).toBeChecked();
    expect(noCoupon).not.toBeChecked();

    await user.click(rate);
    expect(context.setCoupon).toHaveBeenLastCalledWith("coupon-rate-10");
    await user.click(noCoupon);
    expect(context.setCoupon).toHaveBeenLastCalledWith(null);

    const summary = screen.getByRole("complementary", { name: "주문 금액 요약" });
    expect(within(summary).getByText("-3,000원")).toBeInTheDocument();
    expect(within(summary).getAllByText("13,800원")).toHaveLength(2);
  });

  it("미선택 쿠폰도 최소 주문금액과 부족액을 안내하고 선택을 막는다", async () => {
    const state = makeState();
    const minimumCoupon = { ...fixedCoupon, minimumOrderAmountKrw: 30000 };
    const context = setContext({
      state: {
        ...state,
        coupons: [
          {
            coupon: minimumCoupon,
            applicable: false,
            unavailableReason: "최소 주문금액을 채워 주세요.",
            missingAmountKrw: 16200,
          },
          { coupon: rateCoupon, applicable: true },
        ],
      },
    });
    const user = userEvent.setup();
    render(<CheckoutPage />);

    const fixed = screen.getByRole("radio", { name: "3천원 할인 쿠폰, 3,000원 할인" });
    expect(fixed).toBeDisabled();
    expect(fixed).toHaveAttribute("aria-describedby", "coupon-coupon-fixed-3000-minimum coupon-coupon-fixed-3000-reason");
    expect(screen.getByText("할인 전 상품 금액 30,000원 이상")).toBeInTheDocument();
    expect(screen.getByText("최소 주문금액을 채워 주세요. 16,200원 더 담아주세요.")).toBeInTheDocument();
    await user.click(fixed);
    expect(context.setCoupon).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "쿠폰 사용 안 함" })).toBeChecked();
    expect(screen.getByRole("button", { name: "모의 주문하기" })).not.toHaveAttribute("aria-disabled", "true");
  });

  it("기간 밖 쿠폰의 한국시간 조건과 사유를 표시하고 기존 선택을 유지한다", () => {
    const state = makeState();
    const timedCoupon = {
      ...fixedCoupon,
      validFrom: "2026-09-14T15:30:00.000Z",
      validTo: "2026-09-28T15:30:00.000Z",
    };
    setContext({
      state: {
        ...state,
        coupons: [{ coupon: timedCoupon, applicable: false, unavailableReason: "사용 기간이 지난 쿠폰입니다." }],
        cart: {
          ...state.cart,
          selectedCoupon: { coupon: timedCoupon, applicable: false, unavailableReason: "사용 기간이 지난 쿠폰입니다." },
        },
      },
    });
    render(<CheckoutPage />);

    const timed = screen.getByRole("radio", { name: "3천원 할인 쿠폰, 3,000원 할인" });
    expect(timed).toBeChecked();
    expect(timed).toBeDisabled();
    expect(timed).toHaveAttribute("aria-describedby", "coupon-coupon-fixed-3000-validity coupon-coupon-fixed-3000-reason");
    expect(screen.getByText("사용 기간 2026. 09. 15. 00:30 ~ 2026. 09. 29. 00:30")).toBeInTheDocument();
    expect(screen.getByText("사용 기간이 지난 쿠폰입니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "모의 주문하기" })).not.toHaveAttribute("aria-disabled", "true");
    const summary = screen.getByRole("complementary", { name: "주문 금액 요약" });
    expect(within(summary).getByText("16,800원")).toBeInTheDocument();
  });

  it("빈 장바구니에서는 주문할 수 없다", () => {
    setContext({ state: makeState(0) });
    render(<CheckoutPage />);
    expect(screen.getByText("주문할 상품이 없습니다.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "모의 주문하기" })).not.toBeInTheDocument();
  });

  it("판매중단 상품을 표시하고 주문 실행을 막는다", async () => {
    const context = setContext({ state: makeState(2, false) });
    const user = userEvent.setup();
    render(<CheckoutPage />);

    expect(screen.getByText("판매중단")).toBeInTheDocument();
    expect(screen.getByText("판매중단 상품을 장바구니에서 삭제해 주세요.")).toBeInTheDocument();
    const orderButton = screen.getByRole("button", { name: "모의 주문하기" });
    expect(orderButton).toHaveAttribute("aria-disabled", "true");
    await user.click(orderButton);
    expect(context.placeOrder).not.toHaveBeenCalled();
  });

  it("빈 주문 화면에서 사용자 전환 중 상품 링크의 DOM을 유지하고 이동을 막는다", () => {
    setContext({ state: makeState(0), interactionLocked: true });
    render(<CheckoutPage />);
    const link = screen.getByRole("link", { name: "상품 둘러보기" });
    expect(link).toHaveAttribute("href", "/");
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(fireEvent.click(link)).toBe(false);
  });
});

describe("주문 완료 페이지", () => {
  it("현재 상품 대신 저장된 주문의 이름과 단가, 수량, 번호, 시각을 표시한다", () => {
    setContext();
    render(<OrderComplete order={order} />);
    expect(screen.getByRole("heading", { level: 1, name: "주문이 완료되었습니다" })).toBeInTheDocument();
    const item = screen.getByRole("article", { name: "주문 당시 사과 주문 내역" });
    expect(within(item).getByText("6,000원 / 개")).toBeInTheDocument();
    expect(within(item).getByText("2개")).toBeInTheDocument();
    expect(within(item).getByText("12,000원")).toBeInTheDocument();
    expect(screen.queryByText(productName)).not.toBeInTheDocument();
    expect(screen.getByText(order.id)).toBeInTheDocument();
    expect(screen.getByText(/12:00:00 \(한국 시간\)/)).toHaveAttribute("datetime", order.createdAt);
    const summary = screen.getByRole("complementary", { name: "완료된 주문 정보" });
    expect(within(summary).getByText(fixedCoupon.name)).toBeInTheDocument();
    expect(within(summary).getByText("-3,000원")).toBeInTheDocument();
    expect(within(summary).getByText("9,000원")).toBeInTheDocument();
    expect(within(summary).getByText("(무료)")).toBeInTheDocument();
    expect(within(summary).getByText("할인 전 상품 금액 10,000원 이상 무료배송 · 기본 배송비 3,000원")).toBeInTheDocument();
    expect(within(summary).getByText("최종 결제 금액")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "계속 쇼핑하기" })).toHaveAttribute("href", "/");
  });

  it("기존 주문의 결손 세부 금액을 알 수 없음으로 표시한다", () => {
    setContext();
    render(<OrderComplete order={{
      ...order,
      subtotalKrw: null,
      discountKrw: null,
      shippingKrw: null,
      shippingPolicy: null,
    }} />);
    const summary = screen.getByRole("complementary", { name: "완료된 주문 정보" });
    expect(within(summary).getAllByText("알 수 없음")).toHaveLength(4);
    expect(within(summary).queryByText("(무료)")).not.toBeInTheDocument();
    expect(within(summary).getByText("9,000원")).toBeInTheDocument();
  });

  it("배송비가 0원이 아닌 주문에는 무료 표시를 하지 않는다", () => {
    setContext();
    render(<OrderComplete order={{
      ...order,
      shippingKrw: 3000,
      totalKrw: 12000,
    }} />);
    const summary = screen.getByRole("complementary", { name: "완료된 주문 정보" });
    expect(within(summary).getByText("3,000원")).toBeInTheDocument();
    expect(within(summary).queryByText("(무료)")).not.toBeInTheDocument();
  });

  it("주문 소유자가 다르면 주문 정보를 표시하지 않는다", () => {
    setContext({ state: { ...makeState(), user: users[1] } });
    render(<OrderComplete order={order} />);
    expect(screen.queryByText(order.id)).not.toBeInTheDocument();
    expect(screen.queryByText("주문 당시 사과")).not.toBeInTheDocument();
  });
});

it("구매 단계는 순서 목록으로 현재 위치를 표시하고 이동 링크를 만들지 않는다", () => {
  render(<PurchaseSteps current="checkout" />);
  const steps = screen.getByRole("list", { name: "구매 진행 단계" });
  const items = within(steps).getAllByRole("listitem");
  expect(items).toHaveLength(3);
  expect(items[0]).toHaveAttribute("data-state", "complete");
  expect(items[1]).toHaveAttribute("data-state", "current");
  expect(items[2]).toHaveAttribute("data-state", "upcoming");
  expect(within(steps).getByText("주문 확인")).toHaveAttribute("aria-current", "step");
  expect(within(steps).queryByRole("link")).not.toBeInTheDocument();
});
