import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import useLocalAction from "./useLocalAction";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function rejectedDeferred() {
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((_, fail) => { reject = fail; });
  return { promise, reject };
}

function ImmediateLockHarness({ action }: { action: () => Promise<void> }) {
  const [interactionLocked, setInteractionLocked] = useState(false);
  const localAction = useLocalAction(interactionLocked);

  return (
    <>
      <output aria-label="전역 잠금">{interactionLocked ? "잠김" : "해제"}</output>
      <output aria-label="로컬 진행">{localAction.isPending ? "진행 중" : "대기"}</output>
      <button type="button" onClick={() => localAction.runAction(() => {
        setInteractionLocked(true);
        return action();
      })}>실행</button>
    </>
  );
}

describe("useLocalAction", () => {
  it("실행 중인 작업 키와 transition 상태를 표시하고 중복 실행을 막는다", async () => {
    const pending = deferred();
    const action = vi.fn().mockReturnValue(pending.promise);
    const secondAction = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useLocalAction(false));

    act(() => {
      expect(result.current.runAction(action, "add:apple")).toBe(true);
      expect(result.current.runAction(secondAction, "add:pear")).toBe(false);
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(secondAction).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(true);
    expect(result.current.activeActionKey).toBe("add:apple");

    await act(async () => pending.resolve());
    expect(result.current.isPending).toBe(false);
    expect(result.current.activeActionKey).toBeUndefined();
  });

  it("전역 입력이 잠겨 있으면 작업을 시작하지 않는다", () => {
    const action = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useLocalAction(true));

    expect(result.current.runAction(action)).toBe(false);
    expect(action).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(false);
  });

  it("action의 동기 상태 갱신을 transition 밖에서 즉시 반영한다", async () => {
    const pending = deferred();
    render(<ImmediateLockHarness action={() => pending.promise} />);

    fireEvent.click(screen.getByRole("button", { name: "실행" }));
    expect(screen.getByLabelText("전역 잠금")).toHaveTextContent("잠김");
    expect(screen.getByLabelText("로컬 진행")).toHaveTextContent("진행 중");

    await act(async () => pending.resolve());
  });

  it("작업이 실패해도 활성 작업 키를 해제한다", async () => {
    const pending = rejectedDeferred();
    const action = vi.fn().mockReturnValue(pending.promise);
    const { result } = renderHook(() => useLocalAction(false));

    act(() => {
      expect(result.current.runAction(action, "add:apple")).toBe(true);
    });
    expect(result.current.isPending).toBe(true);
    expect(result.current.activeActionKey).toBe("add:apple");

    await expect(act(async () => pending.reject(new Error("failed")))).rejects.toThrow("failed");
    expect(result.current.activeActionKey).toBeUndefined();
  });

  it("action이 동기적으로 실패해도 실행 잠금과 작업 키를 해제한다", () => {
    const failure = new Error("synchronous failure");
    const action = vi.fn(() => { throw failure; });
    const { result } = renderHook(() => useLocalAction(false));

    expect(() => result.current.runAction(action, "add:apple")).toThrow(failure);
    expect(result.current.isPending).toBe(false);
    expect(result.current.activeActionKey).toBeUndefined();

    const nextAction = vi.fn().mockResolvedValue(undefined);
    expect(result.current.runAction(nextAction)).toBe(true);
    expect(nextAction).toHaveBeenCalledTimes(1);
  });
});
