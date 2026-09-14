import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PurchaseProduct } from "@/lib/commerce/types";
import ShopHome from "./ShopHome";

const storefront = vi.hoisted(() => ({
  interactionLocked: false,
  addItem: vi.fn(),
  state: { cart: { shippingPolicy: { freeShippingThresholdKrw: 40000 } } },
}));

vi.mock("./StorefrontProvider", () => ({ useStorefront: () => storefront }));

const products: PurchaseProduct[] = [
  { id: "dummyjson-16", name: "사과", priceKrw: 3900, imageUrl: "https://example.com/apple.jpg", category: "fresh_food" },
  { id: "dummyjson-20", name: "닭고기", priceKrw: 8900, imageUrl: "https://example.com/chicken.jpg", category: "meal_solution" },
  { id: "dummyjson-21", name: "오일", priceKrw: 12900, imageUrl: "https://example.com/oil.jpg", category: "meal_solution" },
  { id: "dummyjson-23", name: "달걀", priceKrw: 6900, imageUrl: "https://example.com/egg.jpg", category: "dairy" },
  { id: "dummyjson-24", name: "생선", priceKrw: 9900, imageUrl: "https://example.com/fish.jpg", category: "fresh_food" },
  { id: "dummyjson-25", name: "피망", priceKrw: 2900, imageUrl: "https://example.com/pepper.jpg", category: "fresh_food" },
  { id: "dummyjson-27", name: "아이스크림", priceKrw: 7900, imageUrl: "https://example.com/icecream.jpg", category: "dairy" },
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

describe("ShopHome", () => {
  it("히어로에서 추천과 전체 상품으로 이동하고 세 상품 섹션을 순서대로 제공한다", () => {
    render(<ShopHome products={products} />);
    expect(screen.getByRole("heading", { level: 1, name: "오늘의 식탁을 채우는 장보기" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "오늘의 추천 만나보기" })).toHaveAttribute("href", "#today-picks");
    expect(screen.getByRole("link", { name: "전체 상품 보기" })).toHaveAttribute("href", "#all-products");
    const picks = screen.getByRole("region", { name: "오늘의 추천" });
    const again = screen.getByRole("region", { name: "다시 담고 싶은 상품" });
    const all = screen.getByRole("region", { name: "전체 상품" });
    expect(picks).toHaveAttribute("id", "today-picks");
    expect(again).toHaveAttribute("id", "buy-again");
    expect(all).toHaveAttribute("id", "all-products");
    expect(picks.compareDocumentPosition(again) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(again.compareDocumentPosition(all) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(again).getByText("샘플 추천", { exact: true })).toBeInTheDocument();
    expect(within(all).getAllByRole("article")).toHaveLength(products.length);
  });

  it("추천과 샘플 상품에 기존 단가를 그대로 표시하고 할인 가격을 만들지 않는다", () => {
    render(<ShopHome products={products} />);
    for (const name of ["오늘의 추천", "다시 담고 싶은 상품", "전체 상품"]) {
      const region = screen.getByRole("region", { name });
      for (const card of within(region).getAllByRole("article")) {
        const product = products.find((item) => item.name === card.getAttribute("aria-label"));
        expect(product).toBeDefined();
        expect(within(card).getByText(`${product!.priceKrw.toLocaleString("ko-KR")}원`, { exact: true })).toBeInTheDocument();
        expect(card.querySelector("del, s")).toBeNull();
        expect(within(card).queryByText(/\d+\s*%/)).not.toBeInTheDocument();
      }
    }
  });

  it.each(["오늘의 추천", "다시 담고 싶은 상품", "전체 상품"])("%s에서 선택한 상품을 정확한 ID로 담는다", async (name) => {
    const user = userEvent.setup();
    render(<ShopHome products={products} />);
    const region = screen.getByRole("region", { name });
    const card = within(region).getAllByRole("article")[0];
    const product = products.find((item) => item.name === card.getAttribute("aria-label"))!;
    expect(within(card).getByRole("link", { name: `${product.name} 상세 보기` })).toHaveAttribute("href", `/products/${product.id}`);
    await user.click(within(card).getByRole("button", { name: `${product.name} 담기` }));
    expect(storefront.addItem).toHaveBeenCalledExactlyOnceWith(product.id);
  });

  it("요청 잠금 중 모든 상품 섹션에서 담기 버튼의 외형과 DOM을 유지한다", () => {
    storefront.interactionLocked = true;
    render(<ShopHome products={products} />);
    for (const name of ["오늘의 추천", "다시 담고 싶은 상품", "전체 상품"]) {
      const buttons = within(screen.getByRole("region", { name })).getAllByRole("button");
      expect(buttons.length).toBeGreaterThan(0);
      buttons.forEach((button) => {
        expect(button).not.toBeDisabled();
        expect(button).toHaveAttribute("aria-disabled", "true");
      });
    }
  });

  it("추천 상품을 담는 동안 선택한 아이콘 버튼만 진행 상태를 표시한다", async () => {
    const request = deferred();
    storefront.addItem.mockReturnValueOnce(request.promise);
    render(<ShopHome products={products} />);
    const picks = screen.getByRole("region", { name: "오늘의 추천" });
    const buttons = within(picks).getAllByRole("button");

    fireEvent.click(buttons[0]);
    expect(buttons[0]).toHaveAttribute("aria-busy", "true");
    expect(buttons[1]).not.toHaveAttribute("aria-busy");

    await act(async () => request.resolve());
  });

  it("고정 추천 ID가 없어도 실제 전달된 상품으로 추천을 채운다", () => {
    const fallbackProducts = products.slice(0, 2).map((product, index) => ({ ...product, id: `fallback-${index}` }));
    render(<ShopHome products={fallbackProducts} />);
    for (const name of ["오늘의 추천", "다시 담고 싶은 상품"]) {
      const region = screen.getByRole("region", { name });
      expect(within(region).getAllByRole("article")).toHaveLength(2);
      expect(within(region).getByRole("link", { name: "사과 상세 보기" })).toHaveAttribute("href", "/products/fallback-0");
    }
  });

  it("상품이 없으면 기존 빈 목록 안내와 홈 탐색을 유지한다", () => {
    render(<ShopHome products={[]} />);
    expect(screen.getByRole("heading", { level: 1, name: "오늘의 식탁을 채우는 장보기" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "전체 상품 보기" })).toHaveAttribute("href", "#all-products");
    expect(within(screen.getByRole("region", { name: "전체 상품" })).getByText("선택한 카테고리에 표시할 상품이 없습니다.")).toBeInTheDocument();
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
  });
});
