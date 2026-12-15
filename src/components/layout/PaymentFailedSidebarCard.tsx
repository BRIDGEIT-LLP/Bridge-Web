"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { getUserSubscription } from "@/services/subscription.service";
import { daysBetween, daysUntil } from "@/lib/subscription-dates";
import { onSubscriptionChanged } from "@/lib/subscription-events";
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
  const [trialTotalDays, setTrialTotalDays] = useState<number | null>(null);
  // Bumped by onSubscriptionChanged (e.g. right after a successful checkout) to
  // force the effect below to refetch — otherwise this card only re-checks on a
  // role change, so it kept showing "Become a member" after the user had just
  // become one, until the next role switch or full remount.
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => onSubscriptionChanged(() => setRefreshToken((n) => n + 1)), []);

  useEffect(() => {
    if (!role || !isUserRole(role)) return;
    let ignore = false;
    getUserSubscription()
      .then((subscription) => {
        if (ignore) return;
        // Always set a definite value, including the "neither" case — this effect
        // re-runs on `role` change (e.g. the sidebar's "Switch User" dev tool), so
        // leaving the previous status in place when the new subscription is
        // active/suspended/none would wrongly keep showing the old role's card.
        if (subscription?.status === "grace") {
          setStatus("grace");
        } else if (subscription?.status === "trial") {
          setStatus("trial");
          setTrialDaysLeft(daysUntil(subscription.end_date));
          setTrialTotalDays(daysBetween(subscription.start_date, subscription.end_date));
        } else {
          setStatus(null);
        }
      })
      .catch(() => {
        // Best-effort — not seeing this card is better than breaking the sidebar.
        // Still must reset on a role switch: otherwise a fetch error for the new
        // role would leave the previous role's card showing, the same stale-state
        // problem as above.
        if (!ignore) setStatus(null);
      });
    return () => {
      ignore = true;
    };
  }, [role, refreshToken]);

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
    // A null here means `end_date` didn't parse — showing "0 days left" in that
    // case would look identical to an expiring-today trial, which is misleading.
    // No card is safer than a wrong one.
    if (trialDaysLeft === null) return null;
    const daysLeft = Math.max(trialDaysLeft, 0);
    const daysLabel = daysLeft === 1 ? "1 day left" : `${daysLeft} days left`;
    // Elapsed fraction of the trial window — null (no total, e.g. an unparseable
    // date) hides the bar entirely rather than guessing a fill amount.
    const elapsedPercent =
      trialTotalDays && trialTotalDays > 0
        ? Math.min(Math.max(((trialTotalDays - daysLeft) / trialTotalDays) * 100, 0), 100)
        : null;
    return (
      <div className="mb-2 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
          <Icon name="stars" size={14} filled />
          Discovery trial
        </span>
        <p className="text-xs font-semibold text-on-surface">{daysLabel}</p>
        {elapsedPercent !== null && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-200/60">
            <div className="h-full rounded-full bg-amber-500" style={{ width: `${elapsedPercent}%` }} />
          </div>
        )}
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
