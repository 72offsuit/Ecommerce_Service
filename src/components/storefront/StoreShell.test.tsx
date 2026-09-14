import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StoreShell from "./StoreShell";

const storefront = vi.hoisted(() => ({
  users: [{ id: "a", name: "사용자 A" }, { id: "b", name: "사용자 B" }],
  state: { user: { id: "a", name: "사용자 A" }, cart: { items: [{ quantity: 2 }, { quantity: 3 }], shippingPolicy: { freeShippingThresholdKrw: 40000 } } },
  interactionLocked: false,
  error: undefined as string | undefined,
  notice: undefined as string | undefined,
  selectUser: vi.fn(),
}));
const navigation = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("./StorefrontProvider", () => ({ useStorefront: () => storefront }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

beforeEach(() => {
  storefront.interactionLocked = false;
  storefront.error = undefined;
  storefront.notice = undefined;
  storefront.selectUser.mockReset().mockResolvedValue(undefined);
  navigation.pathname = "/";
});

describe("StoreShell", () => {
  it("공통 헤더의 실제 경로, 선택 사용자와 총 수량을 표시한다", () => {
    render(<StoreShell><h1>상품 화면</h1></StoreShell>);
    expect(screen.getByRole("link", { name: "장보기 홈" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "장바구니 5개" })).toHaveAttribute("href", "/cart");
    const nav = screen.getByRole("navigation", { name: "주요 메뉴" });
    expect(within(nav).getByRole("link", { name: "홈" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "장바구니" })).not.toHaveAttribute("aria-current");
    expect(within(nav).getByRole("link", { name: "전체 상품" })).toHaveAttribute("href", "/#all-products");
    expect(screen.getByRole("button", { name: "테스트 사용자 변경, 현재 사용자 A" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("main")).toHaveAttribute("id", "store-content");
  });

  it("장바구니 경로에 맞는 현재 메뉴를 표시한다", () => {
    navigation.pathname = "/cart";
    render(<StoreShell>장바구니 화면</StoreShell>);
    const nav = screen.getByRole("navigation", { name: "주요 메뉴" });
    expect(within(nav).getByRole("link", { name: "장바구니" })).toHaveAttribute("aria-current", "page");
  });

  it("사용자 선택을 공유 상태에 전달한다", async () => {
    const user = userEvent.setup();
    render(<StoreShell>상품 화면</StoreShell>);
    await user.click(screen.getByRole("button", { name: "테스트 사용자 변경, 현재 사용자 A" }));
    const menu = screen.getByRole("menu", { name: "테스트 사용자 선택" });
    expect(within(menu).getByRole("menuitemradio", { name: "사용자 A" })).toHaveAttribute("aria-checked", "true");
    await user.click(within(menu).getByRole("menuitemradio", { name: "사용자 B" }));
    expect(storefront.selectUser).toHaveBeenCalledExactlyOnceWith("b");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("Escape로 사용자 메뉴를 닫고 아이콘으로 포커스를 돌린다", async () => {
    const user = userEvent.setup();
    render(<StoreShell>상품 화면</StoreShell>);
    const trigger = screen.getByRole("button", { name: "테스트 사용자 변경, 현재 사용자 A" });
    await user.click(trigger);
    expect(screen.getByRole("menu", { name: "테스트 사용자 선택" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("사용자 전환 중 트리거만 진행 상태를 표시하고 기존 본문, 수량과 안내를 유지한다", async () => {
    const request = deferred();
    storefront.selectUser.mockReturnValueOnce(request.promise);
    storefront.notice = "상품을 담았습니다.";
    const { rerender } = render(<StoreShell><p>이전 사용자의 장바구니</p></StoreShell>);
    const content = screen.getByText("이전 사용자의 장바구니");
    const cartLink = screen.getByRole("link", { name: "장바구니 5개" });
    const trigger = screen.getByRole("button", { name: "테스트 사용자 변경, 현재 사용자 A" });

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "사용자 B" }));
    storefront.interactionLocked = true;
    rerender(<StoreShell><p>이전 사용자의 장바구니</p></StoreShell>);

    expect(screen.getByText("이전 사용자의 장바구니")).toBe(content);
    expect(screen.getByRole("link", { name: "장바구니 5개" })).toBe(cartLink);
    expect(screen.getByText("상품을 담았습니다.")).toBeInTheDocument();
    expect(trigger).not.toBeDisabled();
    expect(trigger).toHaveAttribute("aria-disabled", "true");
    expect(trigger).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("요청을 처리하고 있습니다.")).toBeInTheDocument();

    await act(async () => request.resolve());
  });

  it("오류와 담기 결과 및 장바구니 이동을 안내한다", () => {
    storefront.error = "처리 결과를 확인해 주세요.";
    storefront.notice = "상품을 장바구니에 담았습니다.";
    render(<StoreShell>상품 화면</StoreShell>);
    expect(screen.getByRole("alert")).toHaveTextContent("처리 결과를 확인해 주세요.");
    expect(screen.getByText("상품을 장바구니에 담았습니다.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "장바구니 보기" })).toHaveAttribute("href", "/cart");
  });
});
