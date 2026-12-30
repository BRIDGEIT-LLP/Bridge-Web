"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Ellipsis } from "lucide-react";
import { BottomTabBar, type BottomTabItem } from "@/components/ui/BottomTabBar";
import { getBottomTabsForRole, getNavForRole } from "@/lib/dashboard-nav";
import { AuthProvider, useAuth } from "@/components/auth/AuthProvider";
import { isUserRole } from "@/lib/roles";
import { DashboardSidebar } from "@/components/layout/sidebar";
import { MoreScreen } from "@/components/layout/MoreScreen";
import { DashboardNavbar } from "@/components/layout/navbar";
import { NotificationsProvider } from "@/components/notifications/NotificationsProvider";
import { getSessionLimitStatus } from "@/services/session.service";
import type { ApiError } from "@/lib/axios";
const FULL_SESSION_TOKEN_TYPE = "AUTH_ACCESS_TOKEN";

function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { role, tokenType, isLoaded, logout } = useAuth();
  const hasFullSession = tokenType === FULL_SESSION_TOKEN_TYPE;
  const [verified, setVerified] = useState(false);
  // Set on a non-401 verification failure (network drop, timeout, 500, CORS
  // misconfig) — a 401 is handled globally by axios.ts's interceptor (clears the
  // session + redirects), so it never needs this. Without this, a transient failure
  // would leave the user stuck on "Loading…" forever with no way out.
  const [checkError, setCheckError] = useState(false);
  // Bumped by the Retry button to re-run the verification effect.
  const [retryKey, setRetryKey] = useState(0);
  // Mobile nav drawer (below lg). Owned here because the navbar's hamburger opens it
  // and the sidebar renders it — `onClose` is stable so the sidebar's route-change
  // and Escape effects don't re-run every render.
  const [navOpen, setNavOpen] = useState(false);
  const closeNav = useCallback(() => setNavOpen(false), []);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => {
      if (mq.matches) setNavOpen(false);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const pathname = usePathname();
  // Full-screen "More" page (mobile, user roles with a bottom tab bar).
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => setMoreOpen(false), [pathname]);
  const bottomTabs = role ? getBottomTabsForRole(role) : [];
  const isTabActive = (route: string) =>
    route === "/dashboard" ? pathname === route : pathname.startsWith(route);
  const tabItems: BottomTabItem[] = [
    ...bottomTabs.map((t) => ({
      key: t.key,
      label: t.label,
      icon: t.icon,
      href: t.route,
      // While "More" is up it is the current tab, not the page underneath it.
      active: !moreOpen && isTabActive(t.route),
      // Tapping the current page's tab doesn't change the pathname, so close "More" here.
      onClick: () => setMoreOpen(false),
      // Badge counts are intentionally off for now — pass `badge` here once the
      // dashboard/API counts are ready.
    })),
    { key: "more", label: "More", icon: Ellipsis, active: moreOpen, onClick: () => setMoreOpen((v) => !v) },
  ];
  // "More" lists every nav item the bottom tabs don't already cover, with My profile
  // ahead of Membership.
  const MORE_ORDER = ["offers", "profile", "subscription"];
  const tabRoutes = bottomTabs.map((t) => t.route);
  const moreItems = role
    ? getNavForRole(role)
        .filter((i) => !tabRoutes.includes(i.route))
        .sort((a, b) => (MORE_ORDER.indexOf(a.key) + 1 || 99) - (MORE_ORDER.indexOf(b.key) + 1 || 99))
    : [];

  useEffect(() => {
    if (!isLoaded) return;
    if (!hasFullSession || !role) {
      router.replace("/login");
      return;
    }
  }, [isLoaded, role, hasFullSession, router, retryKey]);

  if (checkError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-on-surface-variant">
        <p>Couldn&apos;t verify your session — check your connection.</p>
        <button
          type="button"
          onClick={() => setRetryKey((k) => k + 1)}
          className="rounded-lg border border-outline-variant px-4 py-2 text-sm font-medium hover:bg-surface-container"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!isLoaded || !role || !hasFullSession) {
    return (
      <div className="flex h-full items-center justify-center text-on-surface-variant">
        <h1>Loading...</h1>
      </div>
    );
  }

  return (
    <NotificationsProvider enabled={isUserRole(role)}>
    {/* Prototype page grey — overriding the tokens also covers pages that paint bg-surface. */}
    <div className="flex h-full bg-surface [--color-background:#f6f8fa] [--color-surface:#f6f8fa]">
      <DashboardSidebar open={navOpen} onClose={closeNav} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <DashboardNavbar onMenuClick={() => setNavOpen(true)} />
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="thin-scrollbar flex-1 overflow-y-auto">{children}</div>
          {bottomTabs.length > 0 && moreOpen && <MoreScreen items={moreItems} onLogout={logout} role={role} />}
        </div>
        {bottomTabs.length > 0 && <BottomTabBar items={tabItems} ariaLabel="Primary navigation" />}
      </div>
    </div>
    </NotificationsProvider>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <DashboardShell>{children}</DashboardShell>
    </AuthProvider>
  );
}
