"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { isUserRole } from "@/lib/roles";
import { OffersScreen, type RoomOffer } from "@/components/dashboard/offers/OffersScreen";
import { fetchAllFundingOfferThreads, fetchDealRooms } from "@/services/deal-room.service";
import type { DealFundingOffer } from "@/components/dashboard/deal-room/types";

/**
 * Offers — funding offers shared in the user's deal rooms, one card per negotiation
 * thread (latest terms). There is no cross-room offers endpoint, so this fans out over
 * the user's rooms and reuses the per-room thread API.
 */
export default function OffersPage() {
  const router = useRouter();
  const { role, isLoaded } = useAuth();
  const [offers, setOffers] = useState<RoomOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLoaded && !isUserRole(role)) router.replace("/dashboard");
  }, [isLoaded, role, router]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchDealRooms()
      .then((rooms) =>
        Promise.all(
          rooms.map((room) =>
            fetchAllFundingOfferThreads(room.id)
              .then((rows) => latestPerThread(rows).map((offer): RoomOffer => ({ offer, room })))
              .catch(() => [] as RoomOffer[]), // one unreachable room shouldn't blank the page
          ),
        ),
      )
      .then((groups) => setOffers(groups.flat()))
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

/** Latest non-draft version of each negotiation thread (input is oldest-first). */
function latestPerThread(rows: DealFundingOffer[]): DealFundingOffer[] {
  const latest = new Map<string, DealFundingOffer>();
  for (const o of rows) {
    if (o.status === "Draft") continue;
    latest.set(o.rootOfferId ?? o.id, o);
  }
  return Array.from(latest.values());
}
