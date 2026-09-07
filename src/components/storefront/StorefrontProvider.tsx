"use client";

import { createContext, useContext, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { PurchaseActions, PurchaseActionResult, PurchaseState, TestUser } from "@/lib/commerce/types";

type StorefrontContextValue = {
  users: TestUser[];
  state: PurchaseState;
  pending: boolean;
  switchingUserId?: string;
  error?: string;
  notice?: string;
  selectUser: (userId: string) => Promise<void>;
  addItem: (productId: string, quantity?: number) => Promise<void>;
  setQuantity: (productId: string, quantity: number) => Promise<void>;
  removeItem: (productId: string) => Promise<void>;
  setCoupon: (couponId: string | null) => Promise<void>;
  placeOrder: () => Promise<void>;
};

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

export function useStorefront() {
  const context = useContext(StorefrontContext);
  if (!context) throw new Error("StorefrontProvider가 필요합니다.");
  return context;
}

type Props = {
  children: ReactNode;
  users: TestUser[];
  initialState: PurchaseState;
  actions: PurchaseActions;
};

export default function StorefrontProvider({ children, users, initialState, actions }: Props) {
  const [state, setState] = useState(initialState);
  const [busy, setBusy] = useState(false);
  const [switchingUserId, setSwitchingUserId] = useState<string>();
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [navigating, startNavigation] = useTransition();
  const inFlight = useRef(false);
  const router = useRouter();
  const pathname = usePathname();

  async function run(
    action: () => Promise<PurchaseActionResult>,
    options: { userId?: string; notice?: string; checkout?: boolean } = {},
  ) {
    if (inFlight.current || navigating) return;
    inFlight.current = true;
    setBusy(true);
    setSwitchingUserId(options.userId);
    setError(undefined);
    setNotice(undefined);

    try {
      const result = await action();
      if (!result.ok) {
        setError(result.message);
        return;
      }

      setState(result.state);
      setNotice(options.notice);
      if (options.checkout && result.order) {
        const orderId = result.order.id;
        startNavigation(() => router.push(`/orders/${encodeURIComponent(orderId)}`));
      } else if (options.userId && pathname.startsWith("/orders/")) {
        startNavigation(() => router.replace("/"));
      }
    } catch {
      setError("처리 결과를 확인하지 못했습니다. 새로고침하여 장바구니를 확인한 뒤 다시 시도해 주세요.");
    } finally {
      inFlight.current = false;
      setBusy(false);
      setSwitchingUserId(undefined);
    }
  }

  return (
    <StorefrontContext.Provider value={{
      users,
      state,
      pending: busy || navigating,
      switchingUserId,
      error,
      notice,
      selectUser: (userId) => run(() => actions.selectUser(userId), { userId }),
      addItem: (productId, quantity = 1) => run(() => actions.addItem(productId, quantity), { notice: "상품을 장바구니에 담았습니다." }),
      setQuantity: (productId, quantity) => run(() => actions.setQuantity(productId, quantity)),
      removeItem: (productId) => run(() => actions.removeItem(productId)),
      setCoupon: (couponId) => run(() => actions.setCoupon(couponId)),
      placeOrder: () => run(actions.checkout, { checkout: true }),
    }}>
      {children}
    </StorefrontContext.Provider>
  );
}
