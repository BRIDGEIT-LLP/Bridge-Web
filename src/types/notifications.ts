/** In-app notification types — mirror Bridge-Server's `/api/v1/notifications` contract. */

export type NotificationCategory = "introductions" | "requests" | "messages" | "deal_rooms" | "offers" | "account";

export interface AppNotification {
  id: number;
  type: string;
  category: NotificationCategory;
  title: string;
  message: string;
  /** Ids for deep-linking (connection_id, deal_room_id, offer_id) + actor_name, etc. */
  data: {
    connection_id?: string | number;
    deal_room_id?: string;
    offer_id?: string | number;
    actor_name?: string;
    [key: string]: unknown;
  } | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export type UnreadByCategory = Partial<Record<NotificationCategory, number>>;

export interface UnreadCounts {
  unread_count: number;
  unread_by_category: UnreadByCategory;
}

export interface NotificationListResponse extends UnreadCounts {
  notifications: AppNotification[];
  pagination: { page: number; limit: number; total: number; has_more: boolean };
}

export interface NotificationPreference {
  category: NotificationCategory;
  in_app: boolean;
  email: boolean;
  /** Account notifications can't be switched off in-app. */
  in_app_locked: boolean;
}

/** Socket payloads (`notification_new`, `notification_counts_updated`). */
export interface NotificationNewPayload extends UnreadCounts {
  notification: AppNotification;
}
export interface NotificationCountsPayload extends UnreadCounts {
  company_id?: string;
}
