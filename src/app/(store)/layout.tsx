import { cookies } from "next/headers";
import type { ReactNode } from "react";
import StorefrontProvider from "@/components/storefront/StorefrontProvider";
import StoreShell from "@/components/storefront/StoreShell";
import { getStorefrontData } from "@/lib/server/commerce/storefront";
import { BROWSER_SESSION_COOKIE } from "@/lib/server/commerce/selection";
import { addItemAction, checkoutAction, recordPageAction, removeItemAction, setCouponAction, setQuantityAction } from "../actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function StoreLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const data = getStorefrontData(cookieStore.get(BROWSER_SESSION_COOKIE)?.value);

  return (
    <StorefrontProvider {...data} actions={{
      addItem: addItemAction,
      setQuantity: setQuantityAction,
      removeItem: removeItemAction,
      setCoupon: setCouponAction,
      checkout: checkoutAction,
    }}>
      <StoreShell onPageVisit={recordPageAction}>{children}</StoreShell>
    </StorefrontProvider>
  );
}
