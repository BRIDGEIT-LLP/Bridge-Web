"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { getUserSubscription } from "@/services/subscription.service";
import { daysUntil } from "@/lib/subscription-dates";
import { isUserRole, type Role } from "@/lib/roles";

/** Small persistent card pinned near the bottom of the sidebar, visible on every
 *  dashboard page, so the user doesn't have to be on the Membership page to notice:
 *  - a renewal payment has failed twice ("grace") — matches the prototype's red
 *    "Payment failed" banner/card.
 *  - the user is still on the free Discovery trial — matches the prototype's amber
 *    "Discovery trial, N days left" card with a "Become a member" button. */
export function PaymentFailedSidebarCard({ role }: { role: Role | null }) {
  const [status, setStatus] = useState<"grace" | "trial" | null>(null);
  const [trialDaysLeft, setTrialDaysLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!role || !isUserRole(role)) return;
    let ignore = false;
    getUserSubscription()
      .then((subscription) => {
        if (ignore || !subscription) return;
        if (subscription.status === "grace") {
          setStatus("grace");
        } else if (subscription.status === "trial") {
          setStatus("trial");
          setTrialDaysLeft(daysUntil(subscription.end_date));
        }
      })
      .catch(() => {
        // Best-effort — not seeing this card is better than breaking the sidebar.
      });
    return () => {
      ignore = true;
    };
  }, [role]);

  if (status === "grace") {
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

  if (status === "trial") {
    const daysLeft = Math.max(trialDaysLeft ?? 0, 0);
    const daysLabel = daysLeft === 1 ? "1 day left" : `${daysLeft} days left`;
    return (
      <div className="mb-2 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
          <Icon name="stars" size={14} filled />
          Discovery trial
        </span>
        <p className="text-xs font-semibold text-on-surface">{daysLabel}</p>
        <Link
          href="/dashboard/subscription"
          className="rounded-lg bg-primary px-3 py-2 text-center text-xs font-bold text-on-primary transition-colors hover:opacity-90"
        >
          Become a member
        </Link>
      </div>
    );
  }

  return null;
}
