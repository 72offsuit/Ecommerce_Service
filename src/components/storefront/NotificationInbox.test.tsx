import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getNotificationInboxAction, selectNotificationAction } from "@/app/notification-actions";
import type { NotificationInboxData } from "@/lib/commerce/notifications";
import NotificationInbox from "./NotificationInbox";

const navigation = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navigation }));
vi.mock("@/app/notification-actions", () => ({
  getNotificationInboxAction: vi.fn(),
  selectNotificationAction: vi.fn(),
}));

const getInbox = vi.mocked(getNotificationInboxAction);
const selectNotification = vi.mocked(selectNotificationAction);

const sample: NotificationInboxData = {
  unreadCount: 1,
  notifications: [{
    id: "delivery-1",
    sentAt: "2026-09-23T09:00:00.000Z",
    readAt: null,
    products: [
      { id: "apple", name: "사과", activeStatus: true },
      { id: "milk", name: "우유", activeStatus: false },
    ],
  }],
};

beforeEach(() => {
  vi.clearAllMocks();
  getInbox.mockResolvedValue({ ok: true, data: sample });
});

describe("NotificationInbox", () => {
  it("초기 개수를 표시하고 열 때 최신 목록을 조회하되 읽음 처리하지 않는다", async () => {
    getInbox.mockResolvedValueOnce({ ok: true, data: { ...sample, unreadCount: 101 } });
    const user = userEvent.setup();
    render(<NotificationInbox interactionLocked={false} />);

    const button = await screen.findByRole("button", { name: "알림, 읽지 않은 알림 101개" });
    expect(within(button).getByText("99+")).toBeInTheDocument();
    await user.click(button);
    const region = await screen.findByRole("region", { name: "알림함" });
    expect(within(region).getByRole("button", { name: "사과 상세 보기" })).toBeInTheDocument();
    expect(within(region).getByText("우유")).toBeInTheDocument();
    expect(within(region).getByText("판매중단")).toBeInTheDocument();
    expect(getInbox).toHaveBeenCalledTimes(2);
    expect(selectNotification).not.toHaveBeenCalled();
  });

  it("상품 선택에 성공하면 읽지 않은 개수를 바꾸고 검증된 상세 경로로 이동한다", async () => {
    selectNotification.mockResolvedValue({ ok: true, href: "/products/apple", unreadCount: 0, unavailable: false });
    const user = userEvent.setup();
    render(<NotificationInbox interactionLocked={false} />);

    await user.click(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" }));
    await user.click(await screen.findByRole("button", { name: "사과 상세 보기" }));

    await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/products/apple"));
    expect(selectNotification).toHaveBeenCalledWith("delivery-1", "apple");
    expect(screen.getByRole("button", { name: "알림, 읽지 않은 알림 없음" })).toHaveAttribute("aria-expanded", "false");
  });

  it("모든 상품이 판매 중단되면 알림 확인으로 읽음 처리하고 현재 상태를 안내한다", async () => {
    const inactive: NotificationInboxData = {
      unreadCount: 1,
      notifications: [{ ...sample.notifications[0], products: [{ id: "milk", name: "우유", activeStatus: false }] }],
    };
    getInbox
      .mockResolvedValueOnce({ ok: true, data: inactive })
      .mockResolvedValueOnce({ ok: true, data: inactive })
      .mockResolvedValueOnce({ ok: true, data: {
        unreadCount: 0,
        notifications: [{ ...inactive.notifications[0], readAt: "2026-09-23T10:00:00.000Z" }],
      } });
    selectNotification.mockResolvedValue({ ok: true, href: null, unreadCount: 0, unavailable: true });
    const user = userEvent.setup();
    render(<NotificationInbox interactionLocked={false} />);

    await user.click(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" }));
    await user.click(await screen.findByRole("button", { name: "알림 확인" }));

    await waitFor(() => expect(selectNotification).toHaveBeenCalledWith("delivery-1", null));
    expect(await screen.findByText("현재 구매할 수 없는 상품입니다")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 없음" })).toBeInTheDocument();
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("목록 요청 중에는 로딩 상태를 보여 준다", async () => {
    let resolveInbox: ((result: { ok: true; data: NotificationInboxData }) => void) | undefined;
    getInbox
      .mockResolvedValueOnce({ ok: true, data: sample })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveInbox = resolve; }));
    const user = userEvent.setup();
    render(<NotificationInbox interactionLocked={false} />);

    await user.click(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" }));
    expect(screen.getByRole("status")).toHaveTextContent("알림을 불러오는 중입니다.");
    resolveInbox?.({ ok: true, data: sample });
    expect(await screen.findByRole("button", { name: "사과 상세 보기" })).toBeInTheDocument();
  });

  it("조회 오류를 표시하고 재시도로 목록을 불러온다", async () => {
    getInbox
      .mockResolvedValueOnce({ ok: true, data: sample })
      .mockResolvedValueOnce({ ok: false, message: "조회에 실패했습니다." })
      .mockResolvedValueOnce({ ok: true, data: { notifications: [], unreadCount: 0 } });
    const user = userEvent.setup();
    render(<NotificationInbox interactionLocked={false} />);

    await user.click(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("조회에 실패했습니다.");
    await user.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("아직 도착한 알림이 없습니다.")).toBeInTheDocument();
    expect(getInbox).toHaveBeenCalledTimes(3);
  });

  it("Escape는 버튼에 포커스를 돌리고 외부 클릭과 경로 변경은 목록을 닫는다", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<><div data-testid="outside">외부</div><NotificationInbox interactionLocked={false} /></>);
    const button = await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" });

    await user.click(button);
    await screen.findByRole("region", { name: "알림함" });
    await user.keyboard("{Escape}");
    expect(button).toHaveFocus();
    expect(screen.queryByRole("region", { name: "알림함" })).not.toBeInTheDocument();

    await user.click(button);
    await screen.findByRole("region", { name: "알림함" });
    fireEvent.pointerDown(screen.getByTestId("outside"));
    expect(screen.queryByRole("region", { name: "알림함" })).not.toBeInTheDocument();

    await user.click(button);
    await screen.findByRole("region", { name: "알림함" });
    rerender(<><div data-testid="outside">외부</div><NotificationInbox key="/cart" interactionLocked={false} /></>);
    expect(screen.queryByRole("region", { name: "알림함" })).not.toBeInTheDocument();
  });

  it("구매 처리 중 이동을 막고, 알림 선택 요청도 한 번만 보낸다", async () => {
    let resolveSelection: ((value: { ok: true; href: string; unreadCount: number; unavailable: false }) => void) | undefined;
    selectNotification.mockImplementation(() => new Promise((resolve) => { resolveSelection = resolve; }));
    const user = userEvent.setup();
    const { rerender } = render(<NotificationInbox interactionLocked />);
    const button = await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" });
    await user.click(button);
    const product = await screen.findByRole("button", { name: "사과 상세 보기" });
    expect(product).toHaveAttribute("aria-disabled", "true");
    await user.click(product);
    expect(selectNotification).not.toHaveBeenCalled();

    rerender(<NotificationInbox interactionLocked={false} />);
    fireEvent.click(product);
    fireEvent.click(product);
    expect(selectNotification).toHaveBeenCalledTimes(1);
    resolveSelection?.({ ok: true, href: "/products/apple", unreadCount: 0, unavailable: false });
    await waitFor(() => expect(navigation.push).toHaveBeenCalledTimes(1));
  });

  it("알림 선택 중 구매 처리가 시작되면 상세 이동을 보류한다", async () => {
    let resolveSelection: ((value: { ok: true; href: string; unreadCount: number; unavailable: false }) => void) | undefined;
    selectNotification.mockImplementation(() => new Promise((resolve) => { resolveSelection = resolve; }));
    const user = userEvent.setup();
    const { rerender } = render(<NotificationInbox interactionLocked={false} />);
    await user.click(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" }));
    await user.click(await screen.findByRole("button", { name: "사과 상세 보기" }));
    rerender(<NotificationInbox interactionLocked />);
    resolveSelection?.({ ok: true, href: "/products/apple", unreadCount: 0, unavailable: false });

    expect(await screen.findByRole("alert")).toHaveTextContent("잠시 후 다시 선택해 주세요.");
    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("읽음 처리 실패는 이동하지 않고 재시도할 수 있게 안내한다", async () => {
    selectNotification.mockResolvedValue({ ok: false, message: "처리에 실패했습니다." });
    const user = userEvent.setup();
    render(<NotificationInbox interactionLocked={false} />);
    await user.click(await screen.findByRole("button", { name: "알림, 읽지 않은 알림 1개" }));
    await user.click(await screen.findByRole("button", { name: "사과 상세 보기" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("처리에 실패했습니다.");
    expect(navigation.push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "사과 상세 보기" })).toBeInTheDocument();
  });
});
