"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getNotificationInboxAction, selectNotificationAction } from "@/app/notification-actions";
import type { NotificationInboxData } from "@/lib/commerce/notifications";
import styles from "./shell.module.css";

type Props = {
  interactionLocked: boolean;
};

type ListState = "idle" | "loading" | "ready" | "error";

function formatSentAt(value: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function NotificationInbox({ interactionLocked }: Props) {
  const router = useRouter();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const selecting = useRef(false);
  const interactionLockedRef = useRef(interactionLocked);
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationInboxData["notifications"]>([]);
  const [listState, setListState] = useState<ListState>("idle");
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [selectingId, setSelectingId] = useState<string>();

  const load = useCallback(async (showList: boolean) => {
    const currentRequest = ++requestId.current;
    if (showList) {
      setListState("loading");
      setError(undefined);
      setNotice(undefined);
    }

    try {
      const result = await getNotificationInboxAction();
      if (currentRequest !== requestId.current) return;
      if (!result.ok) {
        if (showList) {
          setListState("error");
          setError(result.message);
        }
        return;
      }
      setUnreadCount(result.data.unreadCount);
      setNotifications(result.data.notifications);
      if (showList) setListState("ready");
    } catch {
      if (currentRequest !== requestId.current) return;
      if (showList) {
        setListState("error");
        setError("알림을 불러오지 못했습니다. 다시 시도해 주세요.");
      }
    }
  }, []);

  useEffect(() => {
    interactionLockedRef.current = interactionLocked;
  }, [interactionLocked]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return load(false);
    });
    return () => {
      active = false;
      requestId.current += 1;
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggleOpen() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    void load(true);
  }

  async function select(notificationId: string, productId: string | null) {
    if (interactionLocked || selecting.current) return;
    selecting.current = true;
    setSelectingId(notificationId);
    setError(undefined);
    setNotice(undefined);

    try {
      const result = await selectNotificationAction(notificationId, productId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setUnreadCount(result.unreadCount);
      setNotifications((current) => current.map((notification) => notification.id === notificationId
        ? { ...notification, readAt: notification.readAt ?? new Date().toISOString() }
        : notification));

      if (result.unavailable || !result.href) {
        setNotice("현재 구매할 수 없는 상품입니다");
        void load(false);
        return;
      }
      if (interactionLockedRef.current) {
        setError("요청을 처리하고 있습니다. 잠시 후 다시 선택해 주세요.");
        return;
      }
      setOpen(false);
      router.push(result.href);
    } catch {
      setError("알림을 처리하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      selecting.current = false;
      setSelectingId(undefined);
    }
  }

  return (
    <div ref={rootRef} className={styles.notificationRoot}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.notificationButton}
        aria-label={unreadCount ? `알림, 읽지 않은 알림 ${unreadCount}개` : "알림, 읽지 않은 알림 없음"}
        aria-expanded={open}
        aria-controls="notification-inbox"
        onClick={toggleOpen}
      >
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" />
          <path d="M10 21h4" />
        </svg>
        <span className={styles.notificationLabel}>알림</span>
        {unreadCount > 0 && <span aria-hidden="true" className={styles.notificationCount}>{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>

      {open && (
        <section id="notification-inbox" className={styles.notificationPanel} role="region" aria-label="알림함">
          <div className={styles.notificationHeading}>
            <h2>알림함</h2>
            <button type="button" className={styles.notificationClose} aria-label="알림함 닫기" onClick={() => setOpen(false)}>×</button>
          </div>
          {listState === "loading" && <p className={styles.notificationMessage} role="status">알림을 불러오는 중입니다.</p>}
          {listState === "error" && (
            <div className={styles.notificationMessage}>
              <p role="alert">{error}</p>
              <button type="button" className={styles.notificationRetry} onClick={() => void load(true)}>다시 시도</button>
            </div>
          )}
          {listState === "ready" && notifications.length === 0 && <p className={styles.notificationMessage}>아직 도착한 알림이 없습니다.</p>}
          {listState === "ready" && notifications.length > 0 && (
            <div className={styles.notificationList}>
              {notifications.map((notification) => {
                const hasActiveProduct = notification.products.some((product) => product.activeStatus);
                return (
                  <article key={notification.id} className={styles.notificationItem} data-unread={notification.readAt === null}>
                    <div className={styles.notificationMeta}>
                      <strong>재구매 알림</strong>
                      {notification.readAt === null && <span className={styles.notificationUnread}>읽지 않음</span>}
                    </div>
                    <time dateTime={notification.sentAt} className={styles.notificationTime}>{formatSentAt(notification.sentAt)}</time>
                    <ul className={styles.notificationProducts}>
                      {notification.products.map((product) => (
                        <li key={product.id}>
                          {product.activeStatus ? (
                            <button
                              type="button"
                              className={styles.notificationProduct}
                              aria-label={`${product.name} 상세 보기`}
                              aria-disabled={interactionLocked || selectingId !== undefined || undefined}
                              onClick={() => void select(notification.id, product.id)}
                            >{product.name}<span aria-hidden="true">›</span></button>
                          ) : (
                            <span className={styles.notificationInactive}>{product.name}<span>판매중단</span></span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {!hasActiveProduct && (
                      <button
                        type="button"
                        className={styles.notificationAcknowledge}
                        aria-disabled={interactionLocked || selectingId !== undefined || undefined}
                        onClick={() => void select(notification.id, null)}
                      >알림 확인</button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
          {listState === "ready" && error && <p role="alert" className={styles.notificationFeedback}>{error}</p>}
          {listState === "ready" && notice && <p role="status" className={styles.notificationFeedback}>{notice}</p>}
        </section>
      )}
    </div>
  );
}
