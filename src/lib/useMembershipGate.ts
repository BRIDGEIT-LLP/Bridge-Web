"use client";

import { useEffect, useState } from "react";
import { getUserSubscription } from "@/services/subscription.service";
import type { UserSubscriptionData } from "@/types/api.types";

/**
 * Whether the signed-in user currently has premium access — 'active' or
 * 'trial' both count (FRD §3.5: the Discovery trial grants full access for
 * its window, not a degraded preview). Drives the paywall modal (S39):
 * gated actions check `hasAccess` before proceeding, and show the modal
 * instead when it's false.
 *
 * Also exposes `status` so a caller can tell a never-subscribed/trial-ended
 * user (show the generic "become a member" paywall) apart from a
 * `grace`/`suspended` user (already paid before — the generic paywall copy
 * "is for members" is actively wrong for them; they need "fix your payment"
 * / "renew", not a sales pitch).
 */
export function useMembershipGate() {
  const [hasAccess, setHasAccess] = useState<boolean | null>(null);
  const [status, setStatus] = useState<UserSubscriptionData["status"] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getUserSubscription()
      .then((subscription) => {
        if (cancelled) return;
        setHasAccess(subscription?.status === "active" || subscription?.status === "trial");
        setStatus(subscription?.status ?? null);
      })
      .catch(() => {
        if (!cancelled) setHasAccess(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { hasAccess, status, loading };
}
