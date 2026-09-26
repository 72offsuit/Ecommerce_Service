import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StoreShell from "./StoreShell";

const storefront = vi.hoisted(() => ({
  state: { user: { id: "a", name: "사용자 A" }, cart: { items: [{ quantity: 2 }, { quantity: 3 }], shippingPolicy: { freeShippingThresholdKrw: 40000 } } },
  interactionLocked: false,
  error: undefined as string | undefined,
  notice: undefined as string | undefined,
}));
const navigation = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("./StorefrontProvider", () => ({ useStorefront: () => storefront }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/notification-actions", () => ({
  getNotificationInboxAction: vi.fn().mockResolvedValue({ ok: true, data: { notifications: [], unreadCount: 0 } }),
  selectNotificationAction: vi.fn(),
}));

beforeEach(() => {
  storefront.interactionLocked = false;
  storefront.error = undefined;
  storefront.notice = undefined;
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
    expect(within(nav).getByRole("link", { name: "전체 상품" })).toHaveAttribute("href", "/products");
    expect(screen.queryByRole("button", { name: /사용자 변경/ })).not.toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "store-content");
  });

  it("장바구니 경로에 맞는 현재 메뉴를 표시한다", () => {
    navigation.pathname = "/cart";
    render(<StoreShell>장바구니 화면</StoreShell>);
    const nav = screen.getByRole("navigation", { name: "주요 메뉴" });
    expect(within(nav).getByRole("link", { name: "장바구니" })).toHaveAttribute("aria-current", "page");
  });

  it("전체 상품 경로에 맞는 현재 메뉴를 표시한다", () => {
    navigation.pathname = "/products";
    render(<StoreShell>전체 상품 화면</StoreShell>);
    const nav = screen.getByRole("navigation", { name: "주요 메뉴" });
    expect(within(nav).getByRole("link", { name: "전체 상품" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "홈" })).not.toHaveAttribute("aria-current");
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
