"use server";

import { cookies } from "next/headers";
import type {
  NotificationInboxActionResult,
  SelectNotificationActionResult,
} from "@/lib/commerce/notifications";
import { CommerceError } from "@/lib/server/commerce/errors";
import { getNotificationInbox, selectNotification } from "@/lib/server/commerce/notifications";
import { withCommerceDatabase } from "@/lib/server/commerce/runtime";
import { BROWSER_SESSION_COOKIE, getBrowserCustomer } from "@/lib/server/commerce/selection";

export async function getNotificationInboxAction(): Promise<NotificationInboxActionResult> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(BROWSER_SESSION_COOKIE)?.value;
    const data = withCommerceDatabase((db) => {
      const customer = getBrowserCustomer(db, token);
      return getNotificationInbox(db, customer.id, customer.customerId);
    });
    return { ok: true, data };
  } catch {
    return { ok: false, message: "알림을 불러오지 못했습니다. 다시 시도해 주세요." };
  }
}

export async function selectNotificationAction(
  notificationId: string,
  productId: string | null,
): Promise<SelectNotificationActionResult> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(BROWSER_SESSION_COOKIE)?.value;
    const selection = withCommerceDatabase((db) => {
      const customer = getBrowserCustomer(db, token);
      return selectNotification(db, customer.id, customer.customerId, notificationId, productId);
    });
    return { ok: true, ...selection };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof CommerceError
        ? error.message
        : "알림을 처리하지 못했습니다. 다시 시도해 주세요.",
    };
  }
}
