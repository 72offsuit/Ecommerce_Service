import { render, screen, within } from "@testing-library/react";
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
const fixedCoupon = { id: "coupon-fixed-3000", name: "3천원 할인 쿠폰", kind: "fixed" as const, amountKrw: 3000 };
const rateCoupon = { id: "coupon-rate-10", name: "10% 할인 쿠폰", kind: "rate" as const, rateBps: 1000 };
const order: Order = {
  id: "order-saved-123",
  userId: "a",
  createdAt: "2026-09-06T03:00:00.000Z",
  subtotalKrw: 12000,
  discountKrw: 3000,
  shippingKrw: 0,
  totalKrw: 9000,
  coupon: fixedCoupon,
  items: [{ productId: "apple", name: "주문 당시 사과", unitPriceKrw: 6000, quantity: 2 }],
};

function makeState(quantity = 2): PurchaseState {
  return {
    user: users[0],
    cart: {
      items: quantity ? [{ productId: "apple", name: productName, unitPriceKrw: 6900, quantity, lineTotalKrw: 6900 * quantity }] : [],
      subtotalKrw: 6900 * quantity,
      discountKrw: 0,
      shippingKrw: 0,
      totalKrw: 6900 * quantity,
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
    coupons: [fixedCoupon, rateCoupon],
    cart: {
      ...state.cart,
      discountKrw: 3000,
      totalKrw: 10800,
      selectedCoupon: { coupon: fixedCoupon, applicable: true },
    },
  };
}

function setContext(overrides: Partial<ReturnType<typeof useStorefront>> = {}) {
  const value: ReturnType<typeof useStorefront> = {
    users,
    state: makeState(),
    pending: false,
    switchingUserId: undefined,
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

  it("수량 경계와 처리 중에는 관련 조작을 비활성화한다", () => {
    setContext({ state: makeState(1) });
    const { rerender } = render(<CartPage />);
    expect(screen.getByRole("button", { name: `${productName} 수량 줄이기` })).toBeDisabled();
    setContext({ state: makeState(99) });
    rerender(<CartPage />);
    expect(screen.getByRole("button", { name: `${productName} 수량 늘리기` })).toBeDisabled();
    setContext({ pending: true });
    rerender(<CartPage />);
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
    expect(screen.queryByRole("link", { name: "주문 확인하기" })).not.toBeInTheDocument();
  });

  it("빈 장바구니에서는 주문 진행 없이 상품 목록을 안내한다", () => {
    setContext({ state: makeState(0) });
    render(<CartPage />);
    expect(screen.getByText("장바구니가 비어 있습니다.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "상품 둘러보기" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("link", { name: "주문 확인하기" })).not.toBeInTheDocument();
  });

  it("사용자 전환 중에는 이전 사용자의 상품과 금액을 숨긴다", () => {
    setContext({ pending: true, switchingUserId: "b" });
    render(<CartPage />);
    expect(screen.queryByText(productName)).not.toBeInTheDocument();
    expect(screen.queryByText("13,800원")).not.toBeInTheDocument();
    expect(screen.queryByText("사용자 A님의 장바구니")).not.toBeInTheDocument();
  });

  it("쿠폰 할인을 반영한 최종 결제 금액을 표시한다", () => {
    setContext({ state: makeDiscountedState() });
    render(<CartPage />);
    const summary = screen.getByRole("complementary", { name: "장바구니 금액 요약" });
    expect(within(summary).getByText("-3,000원")).toBeInTheDocument();
    expect(within(summary).getByText("10,800원")).toBeInTheDocument();
    expect(within(summary).getByText("최종 결제 금액")).toBeInTheDocument();
  });
});

describe("주문 확인 페이지", () => {
  it("주문 상품과 사용자, 무료배송 및 모의 결제를 확인한 뒤 주문한다", async () => {
    const context = setContext();
    const user = userEvent.setup();
    render(<CheckoutPage />);
    expect(screen.getByRole("heading", { level: 1, name: "주문 확인" })).toBeInTheDocument();
    expect(screen.getByText("사용자 A")).toBeInTheDocument();
    expect(screen.getByText("무료배송")).toBeInTheDocument();
    expect(screen.getByText("모의 주문으로 배송지를 입력하지 않습니다.")).toBeInTheDocument();
    expect(screen.getByText("모의 결제 · 실제 결제가 이루어지지 않습니다.")).toBeInTheDocument();
    expect(screen.getByText("사용 가능한 쿠폰이 없습니다.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "장바구니 수정하기" })).toHaveAttribute("href", "/cart");
    expect(screen.queryByRole("button", { name: `${productName} 수량 늘리기` })).not.toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: `${productName} 주문 상품` })).getByText("2개")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "모의 주문하기" }));
    expect(context.placeOrder).toHaveBeenCalledTimes(1);
  });

  it("주문 처리 중에는 주문과 장바구니 수정을 비활성화한다", () => {
    setContext({ state: makeDiscountedState(), pending: true });
    render(<CheckoutPage />);
    expect(screen.getByRole("button", { name: "주문을 처리하고 있습니다" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "장바구니 수정하기" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "장바구니 수정하기" })).not.toBeInTheDocument();
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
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
    expect(within(summary).getByText("10,800원")).toBeInTheDocument();
  });

  it("빈 장바구니나 사용자 전환 중에는 주문할 수 없다", () => {
    setContext({ state: makeState(0) });
    const { rerender } = render(<CheckoutPage />);
    expect(screen.getByText("주문할 상품이 없습니다.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "모의 주문하기" })).not.toBeInTheDocument();
    setContext({ switchingUserId: "b", pending: true });
    rerender(<CheckoutPage />);
    expect(screen.queryByText(productName)).not.toBeInTheDocument();
    expect(screen.queryByText("사용자 A")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "모의 주문하기" })).not.toBeInTheDocument();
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
    expect(within(summary).getByText("최종 결제 금액")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "계속 쇼핑하기" })).toHaveAttribute("href", "/");
  });

  it("사용자 전환 중이거나 주문 소유자가 다르면 주문 정보를 표시하지 않는다", () => {
    setContext({ switchingUserId: "b", pending: true });
    const { rerender } = render(<OrderComplete order={order} />);
    expect(screen.queryByText(order.id)).not.toBeInTheDocument();
    setContext({ state: { ...makeState(), user: users[1] } });
    rerender(<OrderComplete order={order} />);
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
