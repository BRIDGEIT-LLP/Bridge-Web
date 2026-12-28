import { api } from "@/lib/axios";
import { API_ENDPOINTS } from "@/config/constant";
import type { ExploreMatch, ExploreMatchesResponse, MatchCardAction, NotRelevantReason } from "@/types/api.types";

/**
 * Explore data — the Matching Engine results powering the swipe deck + grid.
 *
 * Backed by the live `GET /api/v1/matching` endpoint; auth rides on the httpOnly
 * session cookie (the axios instance sets `withCredentials`).
 */

/** Daily connection-request allowance. Carried on the same response as the matches —
 *  it is NOT a separate endpoint. */
export interface ExploreConnectionLimit {
  remaining: number;
  total: number;
}

export interface ExploreMatchesResult {
  matches: ExploreMatch[];
  /** Previously skipped profiles — kept out of `matches` by the server. */
  skippedMatches: ExploreMatch[];
  limit: ExploreConnectionLimit;
}

/** Fetch the current profile's compatibility matches for the Explore views, together
 *  with the daily connection-request allowance that rides on the same response.
 *
 *  Both the deck/grid and the allowance ring used to call this endpoint separately,
 *  which downloaded the identical payload twice per page visit — they now share this
 *  single call (see ExploreView). The `?? 50` fallbacks apply only if the backend
 *  omits the limit fields entirely. */
export type ExploreScope = "strict" | "flexible";

/** `strict` = only your own state; `flexible` = other states as well. */
export async function fetchExploreMatches(scope: ExploreScope = "flexible"): Promise<ExploreMatchesResult> {
  const { data } = await api.get<ExploreMatchesResponse>(
    API_ENDPOINTS.MATCHING(),
    { params: { scope } },
  );
  const total = data.data.requestLimit ?? 50;
  return {
    matches: data.data.matches,
    skippedMatches: data.data.skippedMatches ?? [],
    limit: { total, remaining: data.data.requestsRemaining ?? total },
  };
}

/** Which stored suggestion an event is about, and the card's place on screen (from 1). */
const suggestionFields = (match: ExploreMatch, position?: number) => ({
  ...(match.suggestionId ? { suggestionId: match.suggestionId } : {}),
  ...(position ? { displayedPosition: position } : {}),
});

/** Mark a suggestion "Not relevant" so it is never recommended again. Rejects if it wasn't saved. */
export async function markNotRelevant(match: ExploreMatch, position?: number, reason?: NotRelevantReason | null): Promise<void> {
  await api.post(API_ENDPOINTS.MATCHING_LOG_EVENT, {
    matchProfileId: match.profileId,
    matchRoleId: match.roleId,
    action: "irrelevant_flag",
    compatibilityScore: match.compatibility,
    matchSector: match.primary_sector?.[0] ?? null,
    ...suggestionFields(match, position),
    ...(reason ? { irrelevantReason: reason } : {}),
  });
}

/** Log a card action for matching analytics. Fire-and-forget: never blocks or
 *  interrupts the user, so failures are ignored. */
export function logMatchEvent(match: ExploreMatch, action: MatchCardAction, position?: number): void {
  api
    .post(API_ENDPOINTS.MATCHING_LOG_EVENT, {
      matchProfileId: match.profileId,
      matchRoleId: match.roleId,
      action,
      compatibilityScore: match.compatibility,
      matchSector: match.primary_sector?.[0] ?? null,
      ...suggestionFields(match, position),
    })
    .catch(() => {});
}
