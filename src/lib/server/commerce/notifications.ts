import type { DatabaseSync } from "node:sqlite";
import type {
  NotificationInboxData,
  NotificationProduct,
  ReminderNotification,
} from "../../commerce/notifications";
import { CommerceError } from "./errors";
import { normalizeKstTimestamp } from "./timestamps";
import { withImmediateTransaction } from "./transaction";

type InboxRow = {
  id: string;
  sentAt: string;
  readAt: string | null;
  productId: string | null;
  productName: string | null;
  activeStatus: number | null;
};

type SelectionRow = {
  productId: string;
  activeStatus: number;
};

const unavailableNotification = "알림을 확인할 수 없습니다.";

function countUnreadNotifications(
  db: DatabaseSync,
  userId: string,
  customerId: string,
): number {
  const row = db.prepare(`
    SELECT COUNT(*) AS count
    FROM repurchase_reminder_deliveries d
    JOIN orders o ON o.id = d.last_order_id AND o.user_id = ?
    LEFT JOIN repurchase_reminder_reads r ON r.delivery_id = d.id
    WHERE d.customer_id = ? AND d.status = 'sent' AND r.delivery_id IS NULL
  `).get(userId, customerId) as { count: number };
  return row.count;
}

export function getNotificationInbox(
  db: DatabaseSync,
  userId: string,
  customerId: string,
): NotificationInboxData {
  const rows = db.prepare(`
    SELECT d.id, d.sent_at AS sentAt, r.read_at AS readAt,
      oi.product_id AS productId, oi.name AS productName,
      p.active_status AS activeStatus
    FROM repurchase_reminder_deliveries d
    JOIN orders o ON o.id = d.last_order_id AND o.user_id = ?
    LEFT JOIN repurchase_reminder_reads r ON r.delivery_id = d.id
    LEFT JOIN order_items oi ON oi.order_id = d.last_order_id
    LEFT JOIN products p ON p.id = oi.product_id
    WHERE d.customer_id = ? AND d.status = 'sent'
    ORDER BY d.sent_at DESC, d.id DESC, oi.product_id ASC
  `).all(userId, customerId) as InboxRow[];

  const notifications: ReminderNotification[] = [];
  const byId = new Map<string, ReminderNotification>();
  for (const row of rows) {
    let notification = byId.get(row.id);
    if (!notification) {
      notification = {
        id: row.id,
        sentAt: row.sentAt,
        readAt: row.readAt,
        products: [],
      };
      byId.set(row.id, notification);
      notifications.push(notification);
    }
    if (row.productId !== null) {
      const product: NotificationProduct = {
        id: row.productId,
        name: row.productName!,
        activeStatus: row.activeStatus === 1,
      };
      notification.products.push(product);
    }
  }

  return {
    notifications,
    unreadCount: notifications.filter(({ readAt }) => readAt === null).length,
  };
}

export function selectNotification(
  db: DatabaseSync,
  userId: string,
  customerId: string,
  notificationId: string,
  productId: string | null,
  now: Date = new Date(),
): { href: string | null; unreadCount: number; unavailable: boolean } {
  if (
    typeof notificationId !== "string" || notificationId.length === 0
    || (productId !== null && (typeof productId !== "string" || productId.length === 0))
  ) {
    throw new CommerceError(unavailableNotification);
  }

  return withImmediateTransaction(db, () => {
    const delivery = db.prepare(`
      SELECT d.last_order_id AS orderId
      FROM repurchase_reminder_deliveries d
      JOIN orders o ON o.id = d.last_order_id AND o.user_id = ?
      WHERE d.id = ? AND d.customer_id = ? AND d.status = 'sent'
    `).get(userId, notificationId, customerId) as { orderId: string } | undefined;
    if (!delivery) throw new CommerceError(unavailableNotification);

    const products = db.prepare(`
      SELECT oi.product_id AS productId, p.active_status AS activeStatus
      FROM order_items oi
      JOIN products p ON p.id = oi.product_id
      WHERE oi.order_id = ?
    `).all(delivery.orderId) as SelectionRow[];
    const selected = productId === null
      ? null
      : products.find((product) => product.productId === productId);
    if (
      products.length === 0
      || (productId === null && products.some((product) => product.activeStatus === 1))
      || (productId !== null && !selected)
    ) {
      throw new CommerceError(unavailableNotification);
    }

    db.prepare(`
      INSERT OR IGNORE INTO repurchase_reminder_reads (delivery_id, read_at)
      VALUES (?, ?)
    `).run(notificationId, normalizeKstTimestamp(now.toISOString()));

    const unavailable = selected?.activeStatus !== 1;
    return {
      href: unavailable ? null : `/products/${encodeURIComponent(selected!.productId)}`,
      unreadCount: countUnreadNotifications(db, userId, customerId),
      unavailable,
    };
  });
}
