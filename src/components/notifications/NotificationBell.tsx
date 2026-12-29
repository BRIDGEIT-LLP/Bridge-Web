"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Icon } from "@/components/ui/Icon";
import { useNotifications } from "@/components/notifications/NotificationsProvider";
import { CATEGORY_ICON, notificationRoute, timeAgo } from "@/lib/notification-meta";
import { fetchNotifications, markNotificationRead } from "@/services/notifications.service";
import type { AppNotification } from "@/types/notifications";

const PREVIEW_SIZE = 4;

/**
 * Navbar bell with an unread dot. Opens a popup with the latest notifications and a link to
 * the full Notifications screen. Stays live while open via NotificationsProvider events.
 */
export function NotificationBell() {
  const router = useRouter();
  const pathname = usePathname();
  const { unreadCount, refresh, subscribe } = useNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    fetchNotifications({ page: 1, limit: PREVIEW_SIZE })
      .then((res) => {
        setItems(res.notifications);
        setError(false);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  const toggle = () => {
    if (!open) {
      setLoading(true);
      load();
    }
    setOpen(!open);
  };

  // eslint-disable-next-line react-hooks/set-state-in-effect -- navigating closes the popup
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    const unsubscribe = subscribe(() => load());
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      unsubscribe();
    };
  }, [open, subscribe, load]);

  const openItem = (n: AppNotification) => {
    if (!n.is_read) {
      markNotificationRead(n.id).then(refresh, () => toast.error("Couldn't mark the notification as read."));
    }
    setOpen(false);
    router.push(notificationRoute(n));
  };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        className="relative flex size-10 items-center justify-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-highest hover:text-on-surface"
      >
        <Icon name="notifications" size={22} />
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute right-2.5 top-2.5 size-2 rounded-full bg-error ring-2 ring-surface-container-lowest" />
        )}
      </button>

      {open && (
        // Below `sm` the popup spans the screen — anchored to the bell it would run off the left edge.
        <div
          role="dialog"
          aria-label="Latest notifications"
          className="fixed inset-x-3 top-[68px] z-50 overflow-hidden rounded-2xl border border-[#E3E8EE] bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[360px]"
        >
          <p className="border-b border-[#E3E8EE] px-4 py-3 text-sm font-bold text-[#1A1F2B]">Notifications</p>

          {loading && items.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-[#5B6472]">Loading…</p>
          ) : error ? (
            <p className="px-4 py-6 text-center text-xs text-[#5B6472]">Couldn&apos;t load your notifications.</p>
          ) : items.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-[#5B6472]">No notifications yet.</p>
          ) : (
            <ul className="thin-scrollbar max-h-[60vh] overflow-y-auto">
              {items.map((n) => (
                <li key={n.id} className="border-b border-[#E3E8EE] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F6F8FA] ${
                      n.is_read ? "" : "bg-[#F8FAFE]"
                    }`}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#EAF1FC] text-primary">
                      <Icon name={CATEGORY_ICON[n.category] ?? "notifications"} size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className={`truncate text-[13px] text-[#1A1F2B] ${n.is_read ? "font-medium" : "font-semibold"}`}>
                          {n.title}
                        </span>
                        {!n.is_read && <span aria-label="Unread" className="size-2 shrink-0 rounded-full bg-primary" />}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-[#5B6472]">{n.message}</span>
                      <span className="mt-0.5 block text-xs text-[#5B6472]/80">{timeAgo(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <Link
            href="/dashboard/notifications"
            // Also covers clicking it while already on that screen, where the path doesn't change.
            onClick={() => setOpen(false)}
            className="block border-t border-[#E3E8EE] px-4 py-3 text-center text-[13px] font-semibold text-primary transition-colors hover:bg-[#F6F8FA]"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
