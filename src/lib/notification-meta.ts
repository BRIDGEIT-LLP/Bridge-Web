import type { AppNotification, NotificationCategory } from "@/types/notifications";

/** Filter tabs on the Notifications screen, in display order. */
export type NotificationTab = "all" | "unread" | Exclude<NotificationCategory, "introductions">;

export const NOTIFICATION_TABS: { key: NotificationTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "requests", label: "Requests" },
  { key: "messages", label: "Messages" },
  { key: "deal_rooms", label: "Deal rooms" },
  { key: "offers", label: "Offers" },
  { key: "account", label: "Account" },
];

export const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  introductions: "Introductions",
  requests: "Requests",
  messages: "Messages",
  deal_rooms: "Deal rooms",
  offers: "Offers",
  account: "Account",
};

export const CATEGORY_DESCRIPTION: Record<NotificationCategory, string> = {
  introductions: "Daily AI-matched profiles to preview",
  requests: "Introduction requests and their outcomes",
  messages: "New messages in your deal rooms",
  deal_rooms: "Deal room created, documents, stage changes, closed or archived",
  offers: "Offers sent, countered, accepted or rejected",
  account: "Membership and billing — always on",
};

/** Material Symbols icon per category (matches the sidebar's icons for the same sections). */
export const CATEGORY_ICON: Record<NotificationCategory, string> = {
  introductions: "groups",
  requests: "inbox",
  messages: "chat",
  deal_rooms: "handshake",
  offers: "currency_rupee",
  account: "card_membership",
};

/** Where clicking a notification should take the user. */
export function notificationRoute(n: AppNotification): string {
  const dealRoomId = n.data?.deal_room_id;
  switch (n.category) {
    case "messages":
    case "deal_rooms":
      return dealRoomId ? `/dashboard/deal-room/${dealRoomId}` : "/dashboard/deal-room";
    case "offers":
      return "/dashboard/offers";
    case "requests":
      // An accepted request has a deal room to jump into; otherwise the Requests screen.
      return n.type === "CONNECTION_REQUEST_ACCEPTED" && dealRoomId
        ? `/dashboard/deal-room/${dealRoomId}`
        : "/dashboard/connections";
    case "introductions":
      return "/dashboard/explore";
    case "account":
    default:
      // Verification / onboarding notices have no billing context — send them home.
      return /^(KYC_|WELCOME)/.test(n.type) ? "/dashboard" : "/dashboard/subscription";
  }
}

/** "just now" / "5 min ago" / "yesterday" / "3 days ago" / "12 Dec 2026". */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const diffMs = now - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
