import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PurchaseProduct } from "@/lib/commerce/types";
import ProductDetail from "./ProductDetail";
import ProductListing from "./ProductListing";

const storefront = vi.hoisted(() => ({ pending: false, addItem: vi.fn() }));

vi.mock("./StorefrontProvider", () => ({ useStorefront: () => storefront }));

const products: PurchaseProduct[] = [
  { id: "apple", name: "국내산 사과 1kg", priceKrw: 6900, imageUrl: "https://example.com/apple.jpg" },
  { id: "milk", name: "신선한 우유 1L", priceKrw: 3200, imageUrl: "https://example.com/milk.jpg" },
];

beforeEach(() => {
  storefront.pending = false;
  storefront.addItem.mockReset().mockResolvedValue(undefined);
});

describe("ProductListing", () => {
  it("실제 상품의 이름, 가격과 상세 경로를 제공한다", () => {
    render(<ProductListing products={products} />);
    expect(screen.getByRole("heading", { level: 2, name: "전체 상품" })).toBeInTheDocument();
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
    expect(storefront.addItem).toHaveBeenCalledExactlyOnceWith("apple");
  });

  it("처리 중 담기 버튼을 모두 비활성화한다", () => {
    storefront.pending = true;
    render(<ProductListing products={products} />);
    screen.getAllByRole("button").forEach((button) => expect(button).toBeDisabled());
  });

  it("상품이 없으면 빈 목록을 안내한다", () => {
    render(<ProductListing products={[]} />);
    expect(screen.getByText("표시할 상품이 없습니다.")).toBeInTheDocument();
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
  it("상품의 전체 이름과 단가, 배송비, 모의 주문 조건을 표시한다", () => {
    render(<ProductDetail product={products[0]} />);
    expect(screen.getByRole("heading", { level: 1, name: products[0].name })).toBeInTheDocument();
    expect(screen.getByText("6,900원")).toBeInTheDocument();
    expect(screen.getByText("0원")).toBeInTheDocument();
    expect(screen.getByText("모의 주문으로 진행되며 실제 결제는 발생하지 않습니다.")).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "현재 위치" })).getByRole("link", { name: "전체 상품" })).toHaveAttribute("href", "/");
  });

  it("상세에서 선택한 수량을 담기 요청에 전달한다", async () => {
    const user = userEvent.setup();
    render(<ProductDetail product={products[0]} />);
    expect(screen.getByRole("button", { name: `${products[0].name} 수량 줄이기` })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: `${products[0].name} 수량 늘리기` }));
    await user.click(screen.getByRole("button", { name: `${products[0].name} 2개 담기` }));
    expect(storefront.addItem).toHaveBeenCalledExactlyOnceWith("apple", 2);
  });

  it("처리 중 상세 수량 조절과 담기를 잠근다", () => {
    storefront.pending = true;
    render(<ProductDetail product={products[0]} />);
    screen.getAllByRole("button").forEach((button) => expect(button).toBeDisabled());
  });
});
