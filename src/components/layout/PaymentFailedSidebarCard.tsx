"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { getUserSubscription } from "@/services/subscription.service";
import { isUserRole, type Role } from "@/lib/roles";

/** Small persistent card pinned near the bottom of the sidebar, visible on every
 *  dashboard page, once a renewal payment has failed twice (status "grace") —
 *  so the user doesn't have to be on the Membership page to notice. */
export function PaymentFailedSidebarCard({ role }: { role: Role | null }) {
  const [inGrace, setInGrace] = useState(false);

  useEffect(() => {
    if (!role || !isUserRole(role)) return;
    let ignore = false;
    getUserSubscription()
      .then((subscription) => {
        if (!ignore) setInGrace(subscription?.status === "grace");
      })
      .catch(() => {
        // Best-effort — not seeing this card is better than breaking the sidebar.
      });
    return () => {
      ignore = true;
    };
  }, [role]);

  if (!inGrace) return null;

  return (
    <div className="mb-2 flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
      <span className="inline-flex w-fit items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
        <Icon name="warning" size={14} filled />
        Payment failed
      </span>
      <p className="text-xs text-red-800">Rooms are read-only until payment goes through.</p>
      <Link
        href="/dashboard/subscription"
        className="rounded-lg bg-red-600 px-3 py-2 text-center text-xs font-bold text-white transition-colors hover:opacity-90"
      >
        Update payment
      </Link>
    </div>
  );
}
