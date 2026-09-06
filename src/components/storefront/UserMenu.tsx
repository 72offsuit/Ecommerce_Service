"use client";

import { useEffect, useRef, useState } from "react";
import type { TestUser } from "@/lib/commerce/types";
import styles from "./UserMenu.module.css";

type Props = {
  users: TestUser[];
  activeUserId: string;
  pending: boolean;
  onSelect: (userId: string) => Promise<unknown>;
};

export default function UserMenu({ users, activeUserId, pending, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeUser = users.find((user) => user.id === activeUserId) ?? users[0];

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div className={styles.root} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-label={`테스트 사용자 변경, 현재 ${activeUser?.name ?? "사용자 없음"}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={pending}
        onClick={() => setOpen((current) => !current)}
      >
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      </button>
      {open && (
        <div className={styles.menu} role="menu" aria-label="테스트 사용자 선택">
          {users.map((user) => {
            const selected = user.id === activeUserId;
            return (
              <button
                key={user.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={styles.menuItem}
                disabled={pending}
                onClick={() => {
                  setOpen(false);
                  void onSelect(user.id);
                }}
              >
                <span>{user.name}</span>
                {selected && <span aria-hidden="true" className={styles.check}>✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
