"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { isUserRole } from "@/lib/roles";
import { OffersScreen } from "@/components/dashboard/offers/OffersScreen";
import { fetchMyFundingOffers, type MyFundingOffer } from "@/services/deal-room.service";

/**
 * Offers — funding offers shared in the user's deal rooms, one card per negotiation
 * thread (latest terms). One call to GET /deal-rooms/offers, scoped server-side to the
 * logged-in user (offers they made, received or countered).
 */
export default function OffersPage() {
  const router = useRouter();
  const { role, isLoaded } = useAuth();
  const [offers, setOffers] = useState<MyFundingOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLoaded && !isUserRole(role)) router.replace("/dashboard");
  }, [isLoaded, role, router]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchMyFundingOffers()
      .then((rows) => setOffers(latestPerThread(rows)))
      .catch(() => setError("Couldn't load your offers. Please try again."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() drives loading state
    if (isLoaded && isUserRole(role)) load();
  }, [isLoaded, role, load]);

  if (!isLoaded || !isUserRole(role)) return null;

  return <OffersScreen offers={offers} loading={loading} error={error} onRetry={load} />;
}

/** Latest version of each negotiation thread (input is oldest-first). */
function latestPerThread(rows: MyFundingOffer[]): MyFundingOffer[] {
  const latest = new Map<string, MyFundingOffer>();
  for (const row of rows) latest.set(row.offer.rootOfferId ?? row.offer.id, row);
  return Array.from(latest.values());
}
