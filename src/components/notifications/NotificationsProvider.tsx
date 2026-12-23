"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { io } from "socket.io-client";
import { toast } from "sonner";
import { fetchUnreadCount } from "@/services/notifications.service";
import type {
  NotificationCountsPayload,
  NotificationNewPayload,
  UnreadByCategory,
  UnreadCounts,
} from "@/types/notifications";

/** What the Notifications screen subscribes to so its list stays live. */
export type NotificationEvent =
  | { kind: "new"; payload: NotificationNewPayload }
  | { kind: "counts"; payload: NotificationCountsPayload };

interface NotificationsContextValue {
  unreadCount: number;
  unreadByCategory: UnreadByCategory;
  /** Re-fetches the counts from the server (used after local read actions). */
  refresh: () => Promise<void>;
  /** Overwrites the counts with fresh server numbers (e.g. from a list response). */
  applyCounts: (counts: UnreadCounts) => void;
  /** Subscribe to live events; returns an unsubscribe function. */
  subscribe: (listener: (event: NotificationEvent) => void) => () => void;
}

// Safe default so the navbar/sidebar render (with no badge) outside the provider, e.g. for staff roles.
const NotificationsContext = createContext<NotificationsContextValue>({
  unreadCount: 0,
  unreadByCategory: {},
  refresh: async () => {},
  applyCounts: () => {},
  subscribe: () => () => {},
});

/** Fallback poll — the socket is the primary channel, this covers drops and sleeping tabs. */
const POLL_INTERVAL_MS = 60_000;

interface ProviderProps {
  /** Only the three user roles have notifications; staff would get 403s. */
  enabled: boolean;
  children: React.ReactNode;
}

/**
 * Owns the unread counts shown by the sidebar badge and navbar bell. Counts come from
 * the server (`/notifications/unread-count`), stay live over the `notification_new` /
 * `notification_counts_updated` socket events (the server auto-joins each socket to the
 * user's personal room), and are re-polled once a minute and on tab focus as a fallback.
 */
export function NotificationsProvider({ enabled, children }: ProviderProps) {
  const pathname = usePathname();
  const [counts, setCounts] = useState<UnreadCounts>({ unread_count: 0, unread_by_category: {} });
  const listeners = useRef(new Set<(event: NotificationEvent) => void>());
  // The socket handler is registered once, so it reads the latest path through a ref.
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const applyCounts = useCallback((next: UnreadCounts) => {
    setCounts({ unread_count: next.unread_count, unread_by_category: next.unread_by_category });
  }, []);

  const refresh = useCallback(async () => {
    try {
      applyCounts(await fetchUnreadCount());
    } catch {
      // The badge is a hint — keep the last known value rather than surfacing an error.
    }
  }, [applyCounts]);

  const subscribe = useCallback((listener: (event: NotificationEvent) => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch drives the badge
    void refresh();

    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    const emit = (event: NotificationEvent) => listeners.current.forEach((l) => l(event));
    // Cookies authenticate the handshake (see useDealRoomSocket) — nothing to pass explicitly.
    const socket = io(process.env.NEXT_PUBLIC_API_BASE_URL || undefined, {
      withCredentials: true,
      transports: ["websocket", "polling"],
    });

    socket.on("notification_new", (payload: NotificationNewPayload) => {
      applyCounts(payload);
      emit({ kind: "new", payload });

      const { notification } = payload;
      const current = pathnameRef.current ?? "";
      // No toast when the user is already looking at it: the list itself, or that deal room's chat.
      const viewingList = current.startsWith("/dashboard/notifications");
      const dealRoomId = notification.data?.deal_room_id;
      const viewingThread = notification.category === "messages" && !!dealRoomId && current.includes(String(dealRoomId));
      if (!viewingList && !viewingThread) {
        toast(notification.title, { description: notification.message });
      }
    });
    socket.on("notification_counts_updated", (payload: NotificationCountsPayload) => {
      applyCounts(payload);
      emit({ kind: "counts", payload });
    });
    // Anything missed while disconnected is recovered on reconnect.
    socket.io.on("reconnect", () => void refresh());

    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      socket.disconnect();
    };
  }, [enabled, refresh, applyCounts]);

  const value = useMemo<NotificationsContextValue>(
    () => ({
      unreadCount: counts.unread_count,
      unreadByCategory: counts.unread_by_category,
      refresh,
      applyCounts,
      subscribe,
    }),
    [counts, refresh, applyCounts, subscribe],
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
