import { api } from "@/lib/axios";
import { API_ENDPOINTS } from "@/config/constant";
import type {
  NotificationCategory,
  NotificationListResponse,
  NotificationPreference,
  UnreadCounts,
} from "@/types/notifications";

/** Every Bridge-Server response is `{ success, data, message }` — unwrap `data`. */
interface Envelope<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface FetchNotificationsParams {
  category?: NotificationCategory;
  unread?: boolean;
  page?: number;
  limit?: number;
}

export async function fetchNotifications(params: FetchNotificationsParams = {}): Promise<NotificationListResponse> {
  const { data } = await api.get<Envelope<NotificationListResponse>>(API_ENDPOINTS.NOTIFICATIONS, { params });
  return data.data;
}

export async function fetchUnreadCount(): Promise<UnreadCounts> {
  const { data } = await api.get<Envelope<UnreadCounts>>(API_ENDPOINTS.NOTIFICATIONS_UNREAD_COUNT);
  return data.data;
}

export async function markNotificationRead(id: number): Promise<void> {
  await api.patch(API_ENDPOINTS.NOTIFICATION_READ(id));
}

/** Marks everything read, or just one tab's worth when a category is given. */
export async function markAllNotificationsRead(category?: NotificationCategory): Promise<void> {
  await api.patch(API_ENDPOINTS.NOTIFICATIONS_READ_ALL, undefined, { params: category ? { category } : undefined });
}

export async function fetchNotificationPreferences(): Promise<NotificationPreference[]> {
  const { data } = await api.get<Envelope<NotificationPreference[]>>(API_ENDPOINTS.NOTIFICATIONS_PREFERENCES);
  return data.data;
}

export async function updateNotificationPreferences(
  preferences: { category: NotificationCategory; in_app?: boolean; email?: boolean }[],
): Promise<NotificationPreference[]> {
  const { data } = await api.put<Envelope<NotificationPreference[]>>(API_ENDPOINTS.NOTIFICATIONS_PREFERENCES, {
    preferences,
  });
  return data.data;
}
