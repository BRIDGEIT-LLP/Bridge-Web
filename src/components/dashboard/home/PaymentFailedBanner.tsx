"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { daysUntil } from "@/lib/subscription-dates";
import type { HomeDashboardData } from "@/types/dashboard";

/** Home screen banner shown once a renewal payment has failed twice and the
 *  subscription is in its grace (read-only) window. */
export function PaymentFailedBanner({ membership }: { membership: HomeDashboardData["membership"] }) {
  if (membership.status !== "grace") {
    return null;
  }

  const daysLeft = membership.gracePeriodEndsAt ? daysUntil(membership.gracePeriodEndsAt) : null;
  const pausesLabel =
    daysLeft === null ? null : daysLeft <= 0 ? "today" : daysLeft === 1 ? "in 1 day" : `in ${daysLeft} days`;

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between">
      <span className="flex items-start gap-2.5">
        <Icon name="warning" size={18} className="mt-0.5 shrink-0" />
        <span>
          We couldn&apos;t take your payment after two tries. Your deal rooms are read-only until it goes
          through{pausesLabel ? (
            <>
              , and your membership pauses <span className="font-semibold">{pausesLabel}</span>
            </>
          ) : null}
          .
        </span>
      </span>
      <Link
        href="/dashboard/subscription"
        className="shrink-0 rounded-lg bg-red-600 px-4 py-2 text-center text-xs font-bold text-white transition-colors hover:opacity-90 sm:text-sm"
      >
        Update payment
      </Link>
    </div>
  );
}
