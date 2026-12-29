"use client";

import Link from "next/link";
import { ArrowLeftRight, LogOut } from "lucide-react";
import { Icon } from "@/components/ui/Icon";
import { PaymentFailedSidebarCard } from "@/components/layout/PaymentFailedSidebarCard";
import { SUPPORT_NAV, type NavItem } from "@/lib/dashboard-nav";
import type { Role } from "@/lib/roles";

interface MoreScreenProps {
  /** Items not already in the bottom tab bar, in display order. */
  items: NavItem[];
  onLogout: () => void;
  role: Role;
}

/**
 * Full-screen "More" page for the mobile bottom-tab layout (below `lg`). Replaces
 * the off-canvas drawer for user roles: a single card of rows, each with a chevron.
 * Render it inside a `relative` container — it fills that container.
 */
export function MoreScreen({ items, onLogout, role }: MoreScreenProps) {
  const rowClass = "flex w-full items-center gap-3 px-5 py-4 text-left text-sm font-semibold text-on-surface";
  return (
    <div className="thin-scrollbar absolute inset-0 z-10 overflow-y-auto bg-surface p-4 lg:hidden">
      <h1 className="mb-4 px-1 font-headline text-2xl font-bold text-on-surface">More</h1>
      <ul className="divide-y divide-outline-variant/30 overflow-hidden rounded-2xl border border-outline-variant/30 bg-surface-container-lowest">
        {items.map((item) => (
          <li key={item.key}>
            <Link href={item.route} className={`${rowClass} transition-colors hover:bg-surface-container-low`}>
              <item.icon size={22} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
              <span className="flex-1">{item.label}</span>
              <Icon name="chevron_right" size={20} className="shrink-0 text-on-surface-variant" />
            </Link>
          </li>
        ))}
        {/* Help stays visible but disabled (same as the desktop sidebar). */}
        <li>
          <span aria-disabled="true" className={`${rowClass} cursor-not-allowed opacity-50`}>
            <SUPPORT_NAV.icon size={22} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
            <span className="flex-1">{SUPPORT_NAV.label}</span>
            <Icon name="chevron_right" size={20} className="shrink-0 text-on-surface-variant" />
          </span>
        </li>
        {/* Same disabled entry the desktop sidebar shows. */}
        <li>
          <span aria-disabled="true" className={`${rowClass} cursor-not-allowed opacity-50`}>
            <ArrowLeftRight size={22} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
            <span className="flex-1">Switch User</span>
          </span>
        </li>
      </ul>
      <div className="mt-4 empty:hidden">
        <PaymentFailedSidebarCard role={role} />
      </div>
      <button
        type="button"
        onClick={onLogout}
        className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest px-5 py-4 text-sm font-semibold text-error"
      >
        <LogOut size={22} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
        Logout
      </button>
    </div>
  );
}
