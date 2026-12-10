/**
 * 정적 미리보기(GitHub Pages)에서 `@/app/notification-actions`(서버 액션) 자리에 들어가는 대역.
 * `next.config.ts` 가 STATIC_EXPORT=1 일 때만 이 파일로 바꿔 끼운다. 서버가 없으므로 알림을 지어내지 않고,
 * 동작하지 않는다는 사실을 돌려준다.
 */
import type {
  NotificationInboxActionResult,
  SelectNotificationActionResult,
} from "@/lib/commerce/notifications";

const MESSAGE = "정적 미리보기에서는 알림이 동작하지 않습니다. 서버로 띄운 쇼핑몰에서만 동작합니다.";

export async function getNotificationInboxAction(): Promise<NotificationInboxActionResult> {
  return { ok: false, message: MESSAGE };
}

export async function selectNotificationAction(
  notificationId: string,
  productId: string | null,
): Promise<SelectNotificationActionResult> {
  void notificationId;
  void productId;
  return { ok: false, message: MESSAGE };
}
