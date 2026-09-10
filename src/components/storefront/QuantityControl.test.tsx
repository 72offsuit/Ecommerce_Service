import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import QuantityControl from "./QuantityControl";

describe("QuantityControl", () => {
  it("잠긴 수량 버튼은 native disabled 없이 변경을 막는다", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<QuantityControl label="사과" quantity={2} locked onChange={onChange} />);

    const decrease = screen.getByRole("button", { name: "사과 수량 줄이기" });
    const increase = screen.getByRole("button", { name: "사과 수량 늘리기" });
    expect(decrease).not.toBeDisabled();
    expect(increase).not.toBeDisabled();
    expect(decrease).toHaveAttribute("aria-disabled", "true");
    expect(increase).toHaveAttribute("aria-disabled", "true");
    await user.click(decrease);
    await user.click(increase);
    increase.focus();
    await user.keyboard("{Enter}");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("수량 경계는 native disabled 상태로 유지한다", () => {
    render(<QuantityControl label="사과" quantity={1} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "사과 수량 줄이기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "사과 수량 늘리기" })).not.toBeDisabled();
  });
});
