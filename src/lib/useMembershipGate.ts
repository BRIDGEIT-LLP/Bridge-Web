"use client";

import { useEffect, useState } from "react";
import { getUserSubscription } from "@/services/subscription.service";

/**
 * Whether the signed-in user currently has premium access — 'active' or
 * 'trial' both count (FRD §3.5: the Discovery trial grants full access for
 * its window, not a degraded preview). Drives the paywall modal (S39):
 * gated actions check `hasAccess` before proceeding, and show the modal
 * instead when it's false.
 */
export function useMembershipGate() {
  const [hasAccess, setHasAccess] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getUserSubscription()
      .then((subscription) => {
        if (cancelled) return;
        setHasAccess(subscription?.status === "active" || subscription?.status === "trial");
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

  return { hasAccess, loading };
}
