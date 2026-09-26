import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PurchaseProduct } from "@/lib/commerce/types";
import ProductDetail from "./ProductDetail";
import ProductListing from "./ProductListing";

const storefront = vi.hoisted(() => ({
  interactionLocked: false,
  addItem: vi.fn(),
  state: { cart: { shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 40000 } } },
}));

vi.mock("./StorefrontProvider", () => ({ useStorefront: () => storefront }));

const products: PurchaseProduct[] = [
  { id: "apple", name: "국내산 사과 1kg", priceKrw: 6900, imageUrl: "https://example.com/apple.jpg", category: "fresh_food" },
  { id: "milk", name: "신선한 우유 1L", priceKrw: 3200, imageUrl: "https://example.com/milk.jpg", category: "dairy" },
];

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  storefront.interactionLocked = false;
  storefront.addItem.mockReset().mockResolvedValue(undefined);
});

describe("ProductListing", () => {
  it("실제 상품의 이름, 가격과 상세 경로를 제공한다", () => {
    render(<ProductListing products={products} />);
    expect(screen.getByRole("heading", { level: 1, name: "전체 상품" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "전체 상품" })).toHaveAttribute("id", "all-products");
    const product = screen.getByRole("article", { name: products[0].name });
    expect(within(product).getByRole("link", { name: `${products[0].name} 상세 보기` })).toHaveAttribute("href", "/products/apple");
    expect(within(product).getByRole("heading", { name: products[0].name })).toBeInTheDocument();
    expect(within(product).getByText("6,900원")).toBeInTheDocument();
  });

  it("담기로 선택한 상품 1개 추가를 요청한다", async () => {
    const user = userEvent.setup();
    render(<ProductListing products={products} />);
    await user.click(screen.getByRole("button", { name: `${products[0].name} 담기` }));
    expect(storefront.addItem).toHaveBeenCalledExactlyOnceWith("apple", 1, "list");
  });

  it("전체를 기본 선택하고 한글 카테고리를 키보드로 선택해 상품 수와 목록을 갱신한다", async () => {
    const user = userEvent.setup();
    render(<ProductListing products={products} />);
    const categoryGroup = screen.getByRole("group", { name: "카테고리" });
    const all = within(categoryGroup).getByRole("radio", { name: "전체" });
    const freshFood = within(categoryGroup).getByRole("radio", { name: "신선식품" });
    const dairy = within(categoryGroup).getByRole("radio", { name: "유제품" });

    expect(all).toBeChecked();
    expect(screen.getByText("전체 상품 2개, 필요한 상품을 한눈에 둘러보세요.")).toBeInTheDocument();
    freshFood.focus();
    await user.keyboard("{ArrowRight}{ArrowRight}");
    expect(dairy).toBeChecked();
    expect(screen.getByText("유제품 상품 1개, 필요한 상품을 한눈에 둘러보세요.")).toBeInTheDocument();
    expect(screen.getByRole("article", { name: products[1].name })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: products[0].name })).not.toBeInTheDocument();
  });

  it("검색어와 카테고리를 함께 적용하고 검색어를 지우면 목록을 복원한다", async () => {
    const user = userEvent.setup();
    render(<ProductListing products={products} />);
    const search = screen.getByRole("searchbox", { name: "상품 검색" });

    await user.type(search, "  사과  ");
    expect(screen.getByRole("article", { name: products[1].name })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "검색" }));
    expect(screen.getByRole("article", { name: products[0].name })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: products[1].name })).not.toBeInTheDocument();
    expect(screen.getByText("전체 상품 1개, 필요한 상품을 한눈에 둘러보세요.")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "유제품" }));
    expect(screen.getByText("검색 결과가 없습니다.")).toBeInTheDocument();
    await user.clear(search);
    await user.click(screen.getByRole("button", { name: "검색" }));
    expect(screen.getByRole("article", { name: products[1].name })).toBeInTheDocument();
    expect(screen.getByText("유제품 상품 1개, 필요한 상품을 한눈에 둘러보세요.")).toBeInTheDocument();
  });

  it("영문 상품 이름을 대소문자 구분 없이 찾는다", async () => {
    const user = userEvent.setup();
    render(<ProductListing products={[{ ...products[0], name: "Premium APPLE" }, products[1]]} />);
    await user.type(screen.getByRole("searchbox", { name: "상품 검색" }), "apple");
    await user.click(screen.getByRole("button", { name: "검색" }));
    expect(screen.getByRole("article", { name: "Premium APPLE" })).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: products[1].name })).not.toBeInTheDocument();
  });

  it("공백이 아닌 검색어를 제출할 때만 검색 콜백을 호출한다", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn();
    render(<ProductListing products={products} onSearch={onSearch} />);
    const search = screen.getByRole("searchbox", { name: "상품 검색" });
    const submit = screen.getByRole("button", { name: "검색" });

    await user.type(search, "   ");
    await user.click(submit);
    expect(onSearch).not.toHaveBeenCalled();

    await user.clear(search);
    await user.type(search, "  사과  {enter}");
    expect(onSearch).toHaveBeenCalledTimes(1);
    await user.click(submit);
    expect(onSearch).toHaveBeenCalledTimes(2);
  });

  it("요청 잠금 중 상품 링크와 버튼 DOM 및 색상 클래스를 유지한다", () => {
    storefront.interactionLocked = true;
    render(<ProductListing products={products} />);
    screen.getAllByRole("button", { name: /담기$/ }).forEach((button) => {
      expect(button).not.toBeDisabled();
      expect(button).toHaveAttribute("aria-disabled", "true");
    });
    screen.getAllByRole("link").forEach((link) => expect(link).toHaveAttribute("aria-disabled", "true"));
  });

  it("클릭한 상품 카드만 진행 상태를 표시하고 다른 카드의 DOM을 유지한다", async () => {
    const request = deferred();
    storefront.addItem.mockReturnValueOnce(request.promise);
    const { rerender } = render(<ProductListing products={products} />);
    const first = screen.getByRole("button", { name: `${products[0].name} 담기` });
    const second = screen.getByRole("button", { name: `${products[1].name} 담기` });
    const secondClassName = second.className;

    fireEvent.click(first);
    expect(first).toHaveAttribute("aria-busy", "true");
    expect(second).not.toHaveAttribute("aria-busy");

    storefront.interactionLocked = true;
    rerender(<ProductListing products={products} />);
    expect(screen.getByRole("button", { name: `${products[1].name} 담기` })).toBe(second);
    expect(second).toHaveClass(secondClassName);
    expect(second).toHaveAttribute("aria-disabled", "true");
    expect(second).not.toBeDisabled();

    await act(async () => request.resolve());
  });

  it("상품이 없으면 빈 목록을 안내한다", () => {
    render(<ProductListing products={[]} />);
    expect(screen.getByText("선택한 카테고리에 표시할 상품이 없습니다.")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });

  it("이미지를 불러오지 못해도 실제 상품 정보와 구매 동작을 유지한다", () => {
    render(<ProductListing products={products} />);
    fireEvent.error(screen.getByRole("img", { name: products[0].name }));
    const product = screen.getByRole("article", { name: products[0].name });
    expect(within(product).getByText("상품 이미지를 불러올 수 없습니다.")).toBeInTheDocument();
    expect(within(product).getByText("6,900원")).toBeInTheDocument();
    expect(within(product).getByRole("button", { name: `${products[0].name} 담기` })).toBeEnabled();
  });
});

describe("ProductDetail", () => {
  it("상품의 전체 이름과 단가, 배송비 정책을 표시한다", () => {
    render(<ProductDetail product={products[0]} />);
    expect(screen.getByRole("heading", { level: 1, name: products[0].name })).toBeInTheDocument();
    expect(screen.getByText("6,900원")).toBeInTheDocument();
    expect(screen.getByText("할인 전 상품 금액 40,000원 이상 무료배송 · 미만 3,000원")).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "현재 위치" })).getByRole("link", { name: "전체 상품" })).toHaveAttribute("href", "/products");
  });

  it("상세에서 선택한 수량을 담기 요청에 전달한다", async () => {
    const user = userEvent.setup();
    render(<ProductDetail product={products[0]} />);
    expect(screen.getByRole("button", { name: `${products[0].name} 수량 줄이기` })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: `${products[0].name} 수량 늘리기` }));
    await user.click(screen.getByRole("button", { name: `${products[0].name} 2개 담기` }));
    expect(storefront.addItem).toHaveBeenCalledExactlyOnceWith("apple", 2, "detail");
  });

  it("요청 잠금 중 상세 조작의 DOM을 유지하고 경계값만 native disabled로 표시한다", () => {
    storefront.interactionLocked = true;
    render(<ProductDetail product={products[0]} />);
    expect(screen.getByRole("button", { name: `${products[0].name} 수량 줄이기` })).toBeDisabled();
    expect(screen.getByRole("button", { name: `${products[0].name} 수량 늘리기` })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: `${products[0].name} 수량 늘리기` })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: `${products[0].name} 1개 담기` })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: `${products[0].name} 1개 담기` })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "장바구니 보기" })).toHaveAttribute("href", "/cart");
  });
});
