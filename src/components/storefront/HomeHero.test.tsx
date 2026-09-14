import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PurchaseProduct } from "@/lib/commerce/types";
import HomeHero from "./HomeHero";

const storefront = vi.hoisted(() => ({
  interactionLocked: false,
  state: { cart: { shippingPolicy: { freeShippingThresholdKrw: 40000 } } },
}));
vi.mock("./StorefrontProvider", () => ({ useStorefront: () => storefront }));

const products: PurchaseProduct[] = [
  { id: "apple", name: "사과", priceKrw: 3900, imageUrl: "https://example.com/apple.jpg", category: "fresh_food" },
  { id: "egg", name: "달걀", priceKrw: 6900, imageUrl: "https://example.com/egg.jpg", category: "dairy" },
  { id: "milk", name: "우유", priceKrw: 2900, imageUrl: "https://example.com/milk.jpg", category: "dairy" },
];

let hidden = false;
let reducedMotion = false;
let mediaEvents: EventTarget;

function advance(milliseconds: number) {
  act(() => vi.advanceTimersByTime(milliseconds));
}

function activeSlide(number: number) {
  return screen.getByRole("group", { name: `${number} / 3` });
}

function setReducedMotion(value: boolean) {
  reducedMotion = value;
  act(() => mediaEvents.dispatchEvent(Object.assign(new Event("change"), { matches: value })));
}

function setHidden(value: boolean) {
  hidden = value;
  act(() => document.dispatchEvent(new Event("visibilitychange")));
}

beforeEach(() => {
  vi.useFakeTimers();
  storefront.interactionLocked = false;
  hidden = false;
  reducedMotion = false;
  mediaEvents = new EventTarget();
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({
    get matches() { return reducedMotion; },
    media: query,
    onchange: null,
    addEventListener: mediaEvents.addEventListener.bind(mediaEvents),
    removeEventListener: mediaEvents.removeEventListener.bind(mediaEvents),
    dispatchEvent: mediaEvents.dispatchEvent.bind(mediaEvents),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  })));
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("HomeHero", () => {
  it("첫 배너와 현재 위치, 상품 섹션으로 이동하는 링크를 제공한다", () => {
    render(<HomeHero products={products} />);
    expect(screen.getByRole("region", { name: "장보기 기획전" })).toHaveAttribute("aria-roledescription", "캐러셀");
    expect(activeSlide(1)).toHaveAttribute("aria-roledescription", "슬라이드");
    expect(activeSlide(1).closest("[aria-live]")).toHaveAttribute("aria-live", "off");
    expect(screen.getByRole("heading", { level: 1, name: "오늘의 식탁을 채우는 장보기" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1번 배너 보기" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "오늘의 추천 만나보기" })).toHaveAttribute("href", "#today-picks");
    expect(screen.getByRole("link", { name: "전체 상품 보기" })).toHaveAttribute("href", "#all-products");
  });

  it("5초마다 다음 배너로 전환하고 세 번째 다음은 첫 배너로 돌아온다", () => {
    render(<HomeHero products={products} />);
    advance(4999);
    expect(activeSlide(1)).toBeInTheDocument();
    advance(1);
    expect(within(activeSlide(2)).getByRole("heading", { name: "매일 쓰는 재료를 한곳에서" })).toBeInTheDocument();
    advance(5000);
    expect(within(activeSlide(3)).getByRole("heading", { name: "다채롭게 골라보는 오늘의 메뉴" })).toBeInTheDocument();
    advance(5000);
    expect(activeSlide(1)).toBeInTheDocument();
  });

  it("이전, 다음, 위치 버튼으로 이동하면 자동전환 대기가 다시 5초가 된다", () => {
    render(<HomeHero products={products} />);
    advance(4000);
    fireEvent.click(screen.getByRole("button", { name: "다음 배너" }));
    expect(activeSlide(2)).toBeInTheDocument();
    advance(4999);
    expect(activeSlide(2)).toBeInTheDocument();
    advance(1);
    expect(activeSlide(3)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "이전 배너" }));
    expect(activeSlide(2)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1번 배너 보기" }));
    expect(activeSlide(1)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "이전 배너" }));
    expect(activeSlide(3)).toBeInTheDocument();
  });

  it("명시적으로 정지하면 시간이 지나도 유지하고 재생 시 다시 순환한다", () => {
    render(<HomeHero products={products} />);
    fireEvent.click(screen.getByRole("button", { name: "자동 전환 일시정지" }));
    expect(activeSlide(1).closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    advance(15000);
    expect(activeSlide(1)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "자동 전환 재생" }));
    expect(activeSlide(1).closest("[aria-live]")).toHaveAttribute("aria-live", "off");
    advance(5000);
    expect(activeSlide(2)).toBeInTheDocument();
  });

  it("포인터가 배너 위에 있는 동안 멈추고 벗어난 뒤 재생한다", () => {
    render(<HomeHero products={products} />);
    const hero = screen.getByRole("region", { name: "장보기 기획전" });
    fireEvent.mouseEnter(hero);
    advance(10000);
    expect(activeSlide(1)).toBeInTheDocument();
    fireEvent.mouseLeave(hero);
    advance(5000);
    expect(activeSlide(2)).toBeInTheDocument();
  });

  it("내부 키보드 포커스 이동 중에는 멈추고 외부로 이동하면 재생한다", () => {
    render(<><HomeHero products={products} /><button type="button">배너 밖</button></>);
    act(() => screen.getByRole("button", { name: "다음 배너" }).focus());
    advance(5000);
    expect(activeSlide(1)).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "이전 배너" }).focus());
    advance(5000);
    expect(activeSlide(1)).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "배너 밖" }).focus());
    advance(5000);
    expect(activeSlide(2)).toBeInTheDocument();
  });

  it("재생 버튼을 눌러도 hover와 focus가 해제될 때까지 자동전환을 보류한다", () => {
    render(<><HomeHero products={products} /><button type="button">배너 밖</button></>);
    const hero = screen.getByRole("region", { name: "장보기 기획전" });
    fireEvent.mouseEnter(hero);
    fireEvent.click(screen.getByRole("button", { name: "자동 전환 일시정지" }));
    const play = screen.getByRole("button", { name: "자동 전환 재생" });
    act(() => play.focus());
    fireEvent.click(play);
    advance(5000);
    expect(activeSlide(1)).toBeInTheDocument();
    fireEvent.mouseLeave(hero);
    advance(5000);
    expect(activeSlide(1)).toBeInTheDocument();
    act(() => screen.getByRole("button", { name: "배너 밖" }).focus());
    advance(5000);
    expect(activeSlide(2)).toBeInTheDocument();
  });

  it("문서가 숨겨지면 멈추고 다시 보일 때 새 대기를 시작한다", () => {
    render(<HomeHero products={products} />);
    advance(3000);
    setHidden(true);
    advance(10000);
    expect(activeSlide(1)).toBeInTheDocument();
    setHidden(false);
    advance(4999);
    expect(activeSlide(1)).toBeInTheDocument();
    advance(1);
    expect(activeSlide(2)).toBeInTheDocument();
  });

  it("감소된 모션 설정에서는 자동전환만 멈추고 수동 조작은 허용한다", () => {
    reducedMotion = true;
    render(<HomeHero products={products} />);
    advance(10000);
    expect(activeSlide(1)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다음 배너" }));
    expect(activeSlide(2)).toBeInTheDocument();
    setReducedMotion(false);
    advance(5000);
    expect(activeSlide(3)).toBeInTheDocument();
    setReducedMotion(true);
    advance(5000);
    expect(activeSlide(3)).toBeInTheDocument();
  });

  it("구매 요청 중 자동전환과 컨트롤을 잠그고 요청 후 재개한다", () => {
    const { rerender } = render(<HomeHero products={products} />);
    storefront.interactionLocked = true;
    rerender(<HomeHero products={products} />);
    screen.getAllByRole("button").forEach((button) => {
      expect(button).not.toBeDisabled();
      expect(button).toHaveAttribute("aria-disabled", "true");
    });
    expect(screen.getByRole("link", { name: "오늘의 추천 만나보기" })).toHaveAttribute("href", "#today-picks");
    expect(screen.getByRole("link", { name: "오늘의 추천 만나보기" })).toHaveAttribute("aria-disabled", "true");
    advance(10000);
    expect(activeSlide(1)).toBeInTheDocument();
    storefront.interactionLocked = false;
    rerender(<HomeHero products={products} />);
    expect(screen.getByRole("button", { name: "다음 배너" })).toBeEnabled();
    advance(5000);
    expect(activeSlide(2)).toBeInTheDocument();
  });

  it("언마운트하면 자동전환 타이머를 정리한다", () => {
    const { unmount } = render(<HomeHero products={products} />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
