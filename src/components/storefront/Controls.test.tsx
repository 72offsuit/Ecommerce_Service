import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ActionButton, StoreLink } from "./Controls";

describe("storefront controls", () => {
  it("잠긴 버튼은 기본 버튼 상태를 유지하면서 실행을 막는다", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<ActionButton onClick={onClick}>담기</ActionButton>);

    const button = screen.getByRole("button", { name: "담기" });
    rerender(<ActionButton locked onClick={onClick}>담기</ActionButton>);
    expect(screen.getByRole("button", { name: "담기" })).toBe(button);
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    await user.click(button);
    button.focus();
    await user.keyboard("{Enter}");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("잠긴 링크는 anchor와 href를 유지하면서 클릭 실행을 막는다", async () => {
    const onClick = vi.fn();
    const onAuxClick = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<StoreLink href="/cart" onClick={onClick} onAuxClick={onAuxClick}>장바구니</StoreLink>);

    const link = screen.getByRole("link", { name: "장바구니" });
    fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(onAuxClick).toHaveBeenCalledTimes(1);
    onAuxClick.mockClear();

    rerender(<StoreLink href="/cart" locked onClick={onClick} onAuxClick={onAuxClick}>장바구니</StoreLink>);
    expect(screen.getByRole("link", { name: "장바구니" })).toBe(link);
    expect(link).toHaveAttribute("href", "/cart");
    expect(link).toHaveAttribute("aria-disabled", "true");
    await user.click(link);
    link.focus();
    await user.keyboard("{Enter}");
    expect(fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }))).toBe(false);
    expect(onClick).not.toHaveBeenCalled();
    expect(onAuxClick).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/");
  });
});
