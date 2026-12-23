"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Icon } from "@/components/ui/Icon";
import { AsyncState } from "@/components/ui/AsyncState";
import { useNotifications } from "@/components/notifications/NotificationsProvider";
import { NotificationPreferencesDrawer } from "@/components/notifications/NotificationPreferencesDrawer";
import {
  CATEGORY_ICON,
  NOTIFICATION_TABS,
  notificationRoute,
  timeAgo,
  type NotificationTab,
} from "@/lib/notification-meta";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type FetchNotificationsParams,
} from "@/services/notifications.service";
import type { AppNotification, NotificationCategory } from "@/types/notifications";

const PAGE_SIZE = 20;

const paramsForTab = (tab: NotificationTab): FetchNotificationsParams => {
  if (tab === "all") return {};
  if (tab === "unread") return { unread: true };
  return { category: tab };
};

/** Whether a freshly pushed notification belongs in the tab the user is looking at. */
const matchesTab = (tab: NotificationTab, n: AppNotification) =>
  tab === "all" || (tab === "unread" ? !n.is_read : n.category === tab);

/**
 * Notifications screen — filter tabs, a row per notification (icon, title, relative time,
 * unread dot), "Mark all read" and a Preferences drawer. Stays live: socket events from
 * NotificationsProvider prepend new rows and trigger a silent refetch when read-state
 * changes elsewhere (e.g. opening the deal room clears its message notification).
 */
export function NotificationsScreen() {
  const router = useRouter();
  const { unreadCount, unreadByCategory, applyCounts, refresh, subscribe } = useNotifications();

  const [tab, setTab] = useState<NotificationTab>("all");
  const [items, setItems] = useState<AppNotification[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  // Guards against an older tab's response landing after the user switched tabs.
  const requestId = useRef(0);

  const load = useCallback(
    (forTab: NotificationTab, { silent = false }: { silent?: boolean } = {}) => {
      const id = ++requestId.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      fetchNotifications({ ...paramsForTab(forTab), page: 1, limit: PAGE_SIZE })
        .then((res) => {
          if (id !== requestId.current) return;
          setItems(res.notifications);
          setPage(1);
          setHasMore(res.pagination.has_more);
          applyCounts(res);
        })
        .catch(() => {
          if (id === requestId.current && !silent) setError("Couldn't load your notifications. Please try again.");
        })
        .finally(() => {
          if (id === requestId.current) setLoading(false);
        });
    },
    [applyCounts],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() drives loading state
    load(tab);
  }, [tab, load]);

  // Live updates.
  useEffect(
    () =>
      subscribe((event) => {
        if (event.kind === "counts") {
          // Something was read elsewhere — resync the list without flashing a spinner.
          load(tab, { silent: true });
          return;
        }
        const incoming = event.payload.notification;
        if (!matchesTab(tab, incoming)) return;
        // A collapsed notification (same id) moves to the top with its new text.
        setItems((list) => [incoming, ...list.filter((n) => n.id !== incoming.id)]);
      }),
    [subscribe, tab, load],
  );

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await fetchNotifications({ ...paramsForTab(tab), page: page + 1, limit: PAGE_SIZE });
      setItems((list) => [...list, ...res.notifications.filter((n) => !list.some((x) => x.id === n.id))]);
      setPage(res.pagination.page);
      setHasMore(res.pagination.has_more);
    } catch {
      toast.error("Couldn't load more notifications.");
    } finally {
      setLoadingMore(false);
    }
  };

  const open = async (n: AppNotification) => {
    if (!n.is_read) {
      // Optimistic: dot disappears immediately; the badge resyncs once the server confirms.
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      markNotificationRead(n.id).then(refresh, () => {
        setItems((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: false } : x)));
        toast.error("Couldn't mark the notification as read.");
      });
    }
    router.push(notificationRoute(n));
  };

  const markAll = async () => {
    const category: NotificationCategory | undefined = tab === "all" || tab === "unread" ? undefined : tab;
    const previous = items;
    setItems((list) => (tab === "unread" ? [] : list.map((n) => ({ ...n, is_read: true }))));
    try {
      await markAllNotificationsRead(category);
      await refresh();
    } catch {
      setItems(previous);
      toast.error("Couldn't mark notifications as read. Please try again.");
    }
  };

  const tabBadge = (key: NotificationTab): number =>
    key === "all" ? 0 : key === "unread" ? unreadCount : (unreadByCategory[key] ?? 0);

  return (
    <div className="flex w-full max-w-[1180px] flex-col px-4 pb-10 pt-4 sm:px-8 sm:pt-5">
      <h1 className="mb-[22px] font-headline text-[19px] font-bold tracking-[-0.01em] text-[#1A1F2B]">Notifications</h1>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#E3E8EE]">
        <div role="tablist" className="no-scrollbar flex gap-1 overflow-x-auto overflow-y-hidden">
          {NOTIFICATION_TABS.map((t) => {
            const active = tab === t.key;
            const badge = tabBadge(t.key);
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.key)}
                className={`-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13.5px] font-semibold transition-colors ${
                  active ? "border-primary text-primary" : "border-transparent text-[#5B6472] hover:text-[#1A1F2B]"
                }`}
              >
                {t.label}
                {badge > 0 && (
                  <span className="rounded-full bg-primary px-1.5 text-[11px] font-bold leading-normal text-white">
                    {badge > 99 ? "99+" : badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 pb-2">
          <button
            type="button"
            onClick={() => void markAll()}
            disabled={items.every((n) => n.is_read)}
            className="inline-flex min-h-8 items-center rounded-lg border border-[#CFD6DF] bg-white px-3 text-[12.5px] font-semibold text-primary transition-colors hover:border-primary hover:bg-[#EAF1FC] disabled:cursor-not-allowed disabled:border-[#E3E8EE] disabled:text-[#A8BFE8] disabled:hover:bg-white"
          >
            Mark all read
          </button>
          <button
            type="button"
            onClick={() => setPrefsOpen(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-semibold text-[#5B6472] transition-colors hover:bg-[#F6F8FA] hover:text-[#1A1F2B]"
          >
            <Icon name="settings" size={16} />
            Preferences
          </button>
        </div>
      </div>

      <AsyncState
        loading={loading}
        error={error}
        onRetry={() => load(tab)}
        isEmpty={items.length === 0}
        emptyIcon="notifications"
        emptyText={tab === "unread" ? "You're all caught up." : "No notifications yet."}
      >
        <ul className="overflow-hidden rounded-2xl border border-[#E3E8EE] bg-white">
          {items.map((n) => (
            <li key={n.id} className="border-b border-[#E3E8EE] last:border-b-0">
              <button
                type="button"
                onClick={() => void open(n)}
                className={`flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-[#F6F8FA] ${
                  n.is_read ? "" : "bg-[#F8FAFE]"
                }`}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#EAF1FC] text-primary">
                  <Icon name={CATEGORY_ICON[n.category] ?? "notifications"} size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className={`truncate text-sm ${n.is_read ? "font-medium text-[#1A1F2B]" : "font-semibold text-[#1A1F2B]"}`}>
                      {n.title}
                    </span>
                    {!n.is_read && <span aria-label="Unread" className="size-2 shrink-0 rounded-full bg-primary" />}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-[#5B6472]">{n.message}</span>
                  <span className="mt-0.5 block text-xs text-[#5B6472]/80">{timeAgo(n.created_at)}</span>
                </span>
                <Icon name="chevron_right" size={18} className="shrink-0 text-[#A0A8B5]" />
              </button>
            </li>
          ))}
        </ul>
        {hasMore && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="inline-flex min-h-8 items-center rounded-lg border border-[#CFD6DF] bg-white px-4 text-[12.5px] font-semibold text-primary transition-colors hover:border-primary hover:bg-[#EAF1FC] disabled:opacity-60"
            >
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          </div>
        )}
      </AsyncState>

      <NotificationPreferencesDrawer open={prefsOpen} onClose={() => setPrefsOpen(false)} />
    </div>
  );
}
