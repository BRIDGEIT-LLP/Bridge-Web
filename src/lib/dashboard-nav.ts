/**
 * Single source of truth for the dynamic dashboard sidebar.
 *
 * The sidebar renders `DASHBOARD_NAV[role]` for the current role — to add, remove,
 * rename or reorder a role's menu, edit ONLY this file (same philosophy as
 * onboarding-steps.ts). Routes are nested under `/dashboard/*`; add the matching
 * `src/app/dashboard/<segment>/page.tsx` as each section is built out.
 */

import {
  House,
  Inbox,
  Briefcase,
  IndianRupee,
  Bell,
  CreditCard,
  User,
  Compass,
  Combine,
  SlidersHorizontal,
  Users,
  Banknote,
  ShieldCheck,
  ArrowLeftRight,
  MessageCircleQuestionMark,
  ShieldUser,
  Settings,
  CircleQuestionMark,
  createLucideIcon,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/roles";

/** Two overlapping rings (Introductions) — Lucide has no equivalent. */
const RingsIcon = createLucideIcon("rings", [
  ["circle", { cx: "8", cy: "12", r: "6", key: "left" }],
  ["circle", { cx: "16", cy: "12", r: "6", key: "right" }],
]);

export interface NavItem {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Absolute route under /dashboard. */
  route: string;
}

// Items shared across the three user roles — declared once, reused below.
const DASHBOARD: NavItem = { key: "dashboard", label: "Home", icon: House, route: "/dashboard" };
// Reels temporarily hidden from all roles — uncomment to restore.
// const REELS: NavItem = { key: "reels", label: "Reels", icon: "smart_display", route: "/dashboard/reels" };
// AI Insights temporarily hidden from all roles — uncomment (and the entries below) to restore.
// const AI_INSIGHTS: NavItem = { key: "ai-insights", label: "AI Insights", icon: "auto_awesome", route: "/dashboard/ai-insights" };
const DISCOVER: NavItem = { key: "discover", label: "Discover", icon: Compass, route: "/dashboard/discover" };
const EXPLORE: NavItem = { key: "explore", label: "Introductions", icon: RingsIcon, route: "/dashboard/explore" };
const CONNECTIONS: NavItem = { key: "connections", label: "Requests", icon: Inbox, route: "/dashboard/connections" };
const DEAL_ROOM: NavItem = { key: "deal-room", label: "Deal rooms", icon: Briefcase, route: "/dashboard/deal-room" };
const OFFERS: NavItem = { key: "offers", label: "Offers", icon: IndianRupee, route: "/dashboard/offers" };
const NOTIFICATIONS: NavItem = { key: "notifications", label: "Notifications", icon: Bell, route: "/dashboard/notifications" };
const SUBSCRIPTION: NavItem = { key: "subscription", label: "Membership", icon: CreditCard, route: "/dashboard/subscription" };
const PROFILE: NavItem = { key: "profile", label: "My profile", icon: User, route: "/dashboard/profile" };

// Shared staff (admin / super_admin) menu — declared once, reused for both roles.
const ADMIN_OPT: NavItem[] = [
  DASHBOARD,
  { key: "matching-engine", label: "Matching Engine", icon: Combine, route: "/dashboard/matching-engine" },
  { key: "suggestion-weights", label: "Suggestion Weights", icon: SlidersHorizontal, route: "/dashboard/suggestion-weights" },
  { key: "members", label: "Members", icon: Users, route: "/dashboard/members" },
  { key: "subscription-management", label: "Subscriptions", icon: Banknote, route: "/dashboard/subscription-management" },
  { key: "verification-queue", label: "Verification Queue", icon: ShieldCheck, route: "/dashboard/verification-queue" },
  { key: "role-switch", label: "Role Switch", icon: ArrowLeftRight, route: "/dashboard/role-switch" },
  { key: "faq-management", label: "FAQ Management", icon: MessageCircleQuestionMark, route: "/dashboard/faq-management" },
  PROFILE,
];

const SUPER_ADMIN_OPT: NavItem[] = [
  DASHBOARD,
  { key: "matching-engine", label: "Matching Engine", icon: Combine, route: "/dashboard/matching-engine" },
  { key: "suggestion-weights", label: "Suggestion Weights", icon: SlidersHorizontal, route: "/dashboard/suggestion-weights" },
  { key: "members", label: "Members", icon: Users, route: "/dashboard/members" },
  { key: "subscription-management", label: "Subscriptions", icon: Banknote, route: "/dashboard/subscription-management" },
  { key: "verification-queue", label: "Verification Queue", icon: ShieldCheck, route: "/dashboard/verification-queue" },
  { key: "role-switch", label: "Role Switch", icon: ArrowLeftRight, route: "/dashboard/role-switch" },
  { key: "faq-management", label: "FAQ Management", icon: MessageCircleQuestionMark, route: "/dashboard/faq-management" },
  { key: "admin-management", label: "Admin Management", icon: ShieldUser, route: "/dashboard/admin-management" },
  { key: "system-management", label: "System Management", icon: Settings, route: "/dashboard/system-management" },
  PROFILE,
];

/**
 * Support entry pinned at the bottom of the sidebar for ALL roles.
 * Points to the FAQ page — clicking "Help" shows the FAQ list.
 */
export const SUPPORT_NAV: NavItem = { key: "support", label: "Help", icon: CircleQuestionMark, route: "/dashboard/faq" };

export const DASHBOARD_NAV: Record<Role, NavItem[]> = {
  super_admin: SUPER_ADMIN_OPT,
  admin: ADMIN_OPT,
  startup: [
    DASHBOARD,
    // { key: "find-investors", label: "Find Investors", icon: "savings", route: "/dashboard/find-investors" },
    // REELS,
    // AI_INSIGHTS,
    // DISCOVER,
    EXPLORE,
    CONNECTIONS,
    DEAL_ROOM,
    OFFERS,
    NOTIFICATIONS,
    SUBSCRIPTION,
    PROFILE,
  ],
  investor: [
    DASHBOARD,
    // { key: "browse-startups", label: "Browse Startups", icon: "rocket_launch", route: "/dashboard/browse-startups" },
    // REELS,
    // AI_INSIGHTS,
    // DISCOVER,
    EXPLORE,
    CONNECTIONS,
    DEAL_ROOM,
    OFFERS,
    NOTIFICATIONS,
    SUBSCRIPTION,
    PROFILE,
  ],
  b2b_enterprise: [
    DASHBOARD,
    // { key: "match", label: "Match", icon: Combine, route: "/dashboard/match" },
    // REELS,
    // { key: "global", label: "Global", icon: "public", route: "/dashboard/global" },
    // AI_INSIGHTS,
    // { key: "expand", label: "Expand", icon: "open_in_full", route: "/dashboard/expand" },
    // DISCOVER,
    EXPLORE,
    CONNECTIONS,
    DEAL_ROOM,
    OFFERS,
    NOTIFICATIONS,
    SUBSCRIPTION,
    PROFILE,
  ],
};

/** Primary mobile bottom-tab entry. */
export interface BottomTab {
  key: string;
  label: string;
  icon: string;
  route: string;
}

/**
 * Bottom tab bar (mobile) for the three user roles. A trailing "More" tab, added by
 * the layout, opens the full sidebar drawer. Staff roles have 8+ admin sections so
 * they keep the drawer only — no entry here means no bottom bar.
 */
const USER_BOTTOM_TABS: BottomTab[] = [
  { key: "home", label: "Home", icon: "home", route: "/dashboard" },
  { key: "introductions", label: "Introductions", icon: "group_add", route: "/dashboard/explore" },
  { key: "requests", label: "Requests", icon: "inbox", route: "/dashboard/connections" },
  { key: "rooms", label: "Rooms", icon: "handshake", route: "/dashboard/deal-room" },
];

export function getBottomTabsForRole(role: Role): BottomTab[] {
  return role === "startup" || role === "investor" || role === "b2b_enterprise" ? USER_BOTTOM_TABS : [];
}

/** Nav items for a role (empty array if the role is unknown). */
export function getNavForRole(role: Role): NavItem[] {
  return DASHBOARD_NAV[role] ?? [];
}