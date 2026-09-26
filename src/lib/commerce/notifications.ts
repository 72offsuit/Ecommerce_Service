export type NotificationProduct = {
  id: string;
  name: string;
  activeStatus: boolean;
};

export type ReminderNotification = {
  id: string;
  sentAt: string;
  readAt: string | null;
  products: NotificationProduct[];
};

export type NotificationInboxData = {
  notifications: ReminderNotification[];
  unreadCount: number;
};

export type NotificationInboxActionResult =
  | { ok: true; data: NotificationInboxData }
  | { ok: false; message: string };

export type SelectNotificationActionResult =
  | { ok: true; href: string | null; unreadCount: number; unavailable: boolean }
  | { ok: false; message: string };
