"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Modal } from "@/components/modal/Modal";
import { Icon } from "@/components/ui/Icon";
import { AsyncState } from "@/components/ui/AsyncState";
import { IntroductionCard } from "@/components/dashboard/explore/IntroductionCard";
import { ProposalFormModal, type ProposalRecipient } from "@/components/dashboard/connections/ProposalFormModal";
import { useSenderIdentity } from "@/components/dashboard/connections/sender-identity";
import { companyInitials, matchIntent, prettyTag, ROLE_GRADIENT, ROLE_LABEL } from "@/lib/explore-format";
import { normalizeRole } from "@/lib/roles";
import { fetchExploreMatches, logMatchEvent, markNotRelevant, type ExploreScope } from "@/services/explore.service";
import type { ExploreMatch } from "@/types/api.types";

/**
 * Explore → "Introductions". One scrollable list of rule-based matches from
 * `GET /matching`, with client-side search / filters / sort over that list.
 * Skipping a card hides it for this visit only; card actions are logged as matching events.
 */

type SortKey = "fit" | "newest" | "name";

const ALL = "";

const SELECT_CLASS =
  "h-10 w-full rounded-lg border border-outline-variant/50 bg-surface-container-lowest px-3 text-sm text-on-surface outline-none focus:border-primary";

const fullNameOf = (m: ExploreMatch) =>
  [m.first_name, m.last_name].filter(Boolean).join(" ").trim() || m.organization_name;

/** Sorted, de-duplicated option list for a filter dropdown. */
const uniqueSorted = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));

export function ExploreView() {
  const router = useRouter();
  const [limit, setLimit] = useState({ remaining: 50, total: 50 });
  const [matches, setMatches] = useState<ExploreMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [role, setRole] = useState(ALL);
  const [sector, setSector] = useState(ALL);
  const [state, setState] = useState(ALL);
  const [intent, setIntent] = useState(ALL);
  const [sort, setSort] = useState<SortKey>("fit");
  const [scope, setScope] = useState<ExploreScope>("flexible");
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  // Profiles liked this visit — fills the icon and stops repeat clicks logging again.
  const [liked, setLiked] = useState<Set<string>>(new Set());
  // The suggestion awaiting "Not relevant" confirmation.
  const [removeTarget, setRemoveTarget] = useState<ExploreMatch | null>(null);
  const [removing, setRemoving] = useState(false);

  const [proposalRecipient, setProposalRecipient] = useState<ProposalRecipient | null>(null);
  // Only fetched once the proposal modal is actually opened.
  const { sender } = useSenderIdentity(proposalRecipient != null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchExploreMatches(scope)
      .then(({ matches: next, skippedMatches: nextSkipped, limit: nextLimit }) => {
        // Skipped profiles come back separately; fold them in and mark them skipped.
        setMatches([...next, ...nextSkipped]);
        setSkipped(new Set(nextSkipped.map((m) => m.profileId)));
        setLimit(nextLimit);
      })
      .catch(() => setError("Couldn't load introductions. Please try again."))
      .finally(() => setLoading(false));
  }, [scope]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() drives loading state; runs once on mount
    load();
  }, [load]);

  const roleOptions = useMemo(() => uniqueSorted(matches.map((m) => m.role)), [matches]);
  const sectorOptions = useMemo(() => uniqueSorted(matches.flatMap((m) => m.primary_sector ?? [])), [matches]);
  const stateOptions = useMemo(() => uniqueSorted(matches.map((m) => m.state?.trim())), [matches]);
  const intentOptions = useMemo(() => uniqueSorted(matches.map(matchIntent)), [matches]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = matches.filter((m) => {
      if (skipped.has(m.profileId)) return false;
      if (role && m.role !== role) return false;
      if (sector && !(m.primary_sector ?? []).includes(sector)) return false;
      if (state && m.state?.trim() !== state) return false;
      if (intent && matchIntent(m) !== intent) return false;
      if (q) {
        const haystack = [fullNameOf(m), m.organization_name, ...(m.primary_sector ?? [])].join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
    const joined = (m: ExploreMatch) => (m.created_at ? Date.parse(m.created_at) || 0 : 0);
    return list.sort((a, b) => {
      if (sort === "name") return fullNameOf(a).localeCompare(fullNameOf(b));
      if (sort === "newest") return joined(b) - joined(a) || b.compatibility - a.compatibility;
      return b.compatibility - a.compatibility;
    });
  }, [matches, skipped, query, role, sector, state, intent, sort]);

  const skippedMatches = useMemo(() => matches.filter((m) => skipped.has(m.profileId)), [matches, skipped]);

  const filtersActive = !!(query || role || sector || state || intent);
  const clearFilters = () => {
    setQuery("");
    setRole(ALL);
    setSector(ALL);
    setState(ALL);
    setIntent(ALL);
  };

  const used = Math.max(limit.total - limit.remaining, 0);

  const handleConnect = (m: ExploreMatch) =>
    setProposalRecipient({
      id: m.profileId,
      roleId: m.roleId,
      companyId: m.companyId,
      name: [m.first_name, m.last_name].filter(Boolean).join(" ").trim(),
      company: m.organization_name,
      role: normalizeRole(m.role),
      rationale: m.rationale,
      matchPercentage: m.compatibility,
    });

  const handleViewProfile = (m: ExploreMatch) => {
    logMatchEvent(m, "profile_viewed");
    // The same profile page the Requests screen opens. Fit and reasons travel along because
    // there is no connection yet to read them from.
    const query = new URLSearchParams({
      roleId: String(m.roleId),
      companyId: m.companyId,
      from: "introductions",
      fit: String(m.compatibility),
      why: m.rationale ?? "",
    });
    router.push(`/dashboard/profile/${m.profileId}?${query}`);
  };

  const handleSkip = (m: ExploreMatch) => {
    setSkipped((prev) => new Set(prev).add(m.profileId));
    logMatchEvent(m, "skipped");
  };

  const handleUndoSkip = (m: ExploreMatch) => {
    setSkipped((prev) => {
      const next = new Set(prev);
      next.delete(m.profileId);
      return next;
    });
    logMatchEvent(m, "unskipped");
  };

  const handleLike = (m: ExploreMatch) => {
    if (liked.has(m.profileId)) return;
    setLiked((prev) => new Set(prev).add(m.profileId));
    logMatchEvent(m, "interested_flag");
  };

  const closeRemove = useCallback(() => setRemoveTarget(null), []);

  const handleNotRelevant = async () => {
    const target = removeTarget;
    if (!target) return;
    setRemoving(true);
    try {
      await markNotRelevant(target);
      setMatches((prev) => prev.filter((m) => !(m.profileId === target.profileId && m.roleId === target.roleId)));
      setRemoveTarget(null);
    } catch {
      toast.error("Couldn't mark this profile as not relevant. Please try again.");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="thin-scrollbar h-full overflow-y-auto bg-surface px-3 py-5 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        {/* Title + allowance */}
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-headline text-2xl font-bold text-on-surface">Introductions</h1>
            <p className="mt-1 text-xs text-on-surface-variant">
              Ranked by fit with your profile — sector, intent, location and more.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className="rounded-full border border-outline-variant/40 bg-surface-container-low px-3 py-1 text-xs text-on-surface-variant"
              title={`${limit.remaining} connection requests left`}
            >
              {used} / {limit.total} requests used
            </span>
            <div
              role="group"
              aria-label="Introduction scope"
              className="flex overflow-hidden rounded-lg border border-outline-variant/50 text-xs font-semibold"
            >
              {(["flexible", "strict"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={scope === s}
                  onClick={() => setScope(s)}
                  title={s === "strict" ? "Only your state" : "Your state and other states"}
                  className={`px-3 py-1.5 capitalize transition-colors ${
                    scope === s ? "bg-primary text-on-primary" : "text-on-surface hover:bg-surface-container"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </header>

        {/* Filters */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-[1.5fr_repeat(5,1fr)]">
          <label className="relative col-span-2 sm:col-span-3 lg:col-span-1">
            <Icon
              name="search"
              size={18}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, company, sector"
              aria-label="Search introductions"
              className={`${SELECT_CLASS} pl-9`}
            />
          </label>
          <select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)} className={SELECT_CLASS}>
            <option value={ALL}>All roles</option>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r as keyof typeof ROLE_LABEL] ?? prettyTag(r)}
              </option>
            ))}
          </select>
          <select aria-label="Filter by sector" value={sector} onChange={(e) => setSector(e.target.value)} className={SELECT_CLASS}>
            <option value={ALL}>All sectors</option>
            {sectorOptions.map((s) => (
              <option key={s} value={s}>
                {prettyTag(s)}
              </option>
            ))}
          </select>
          <select aria-label="Filter by state" value={state} onChange={(e) => setState(e.target.value)} className={SELECT_CLASS}>
            <option value={ALL}>All states</option>
            {stateOptions.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <select aria-label="Filter by intent" value={intent} onChange={(e) => setIntent(e.target.value)} className={SELECT_CLASS}>
            <option value={ALL}>Any intent</option>
            {intentOptions.map((i) => (
              <option key={i} value={i}>
                {prettyTag(i)}
              </option>
            ))}
          </select>
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className={SELECT_CLASS}>
            <option value="fit">Best fit</option>
            <option value="newest">Newest member</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>

        {!loading && !error && matches.length > 0 && (
          <div className="flex items-center gap-3 text-xs text-on-surface-variant">
            <span>
              {visible.length} introduction{visible.length === 1 ? "" : "s"}
            </span>
            {filtersActive && (
              <button type="button" onClick={clearFilters} className="font-semibold text-primary hover:underline">
                Clear filters
              </button>
            )}
          </div>
        )}

        <AsyncState
          loading={loading}
          error={error}
          onRetry={load}
          isEmpty={!loading && !error && visible.length === 0}
          emptyIcon="group_off"
          emptyText={
            matches.length === 0
              ? "No introductions right now."
              : "No introductions match your filters."
          }
        >
          <div className="grid grid-cols-1 gap-4 pb-6 lg:grid-cols-2">
            {visible.map((match) => (
              <IntroductionCard
                key={match.profileId}
                match={match}
                onConnect={handleConnect}
                liked={liked.has(match.profileId)}
                onViewProfile={handleViewProfile}
                onSkip={handleSkip}
                onLike={handleLike}
                onFlag={setRemoveTarget}
              />
            ))}
          </div>
        </AsyncState>

        {/* Skipped — kept out of the suggestions above; Undo moves a profile back */}
        {!loading && !error && skippedMatches.length > 0 && (
          <details className="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold text-on-surface">
              <Icon name="arrow_drop_down" size={20} />
              Skipped ({skippedMatches.length})
            </summary>
            <ul className="mt-3 flex flex-col divide-y divide-outline-variant/30">
              {skippedMatches.map((m) => (
                <li key={m.profileId} className="flex items-center gap-3 py-3">
                  <div
                    className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${ROLE_GRADIENT[m.role]} text-xs font-black text-white`}
                  >
                    {companyInitials(fullNameOf(m))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-on-surface">{fullNameOf(m)}</p>
                    <p className="truncate text-xs text-on-surface-variant">{m.organization_name}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUndoSkip(m)}
                    className="text-xs font-semibold text-on-surface-variant hover:text-primary"
                  >
                    Undo
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <Modal
        open={removeTarget !== null}
        onClose={closeRemove}
        closeDisabled={removing}
        title={removeTarget ? `Remove ${fullNameOf(removeTarget)}?` : ""}
        headerBorder={false}
        maxWidthClass="max-w-lg"
        bodyClassName="px-4 pb-2 sm:px-5"
        footer={
          <>
            <button
              type="button"
              onClick={closeRemove}
              disabled={removing}
              className="rounded-xl border border-outline-variant/50 px-4 py-2 text-sm font-semibold text-primary hover:bg-surface-container disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleNotRelevant}
              disabled={removing}
              className="rounded-xl bg-error px-4 py-2 text-sm font-semibold text-on-error disabled:opacity-50"
            >
              Not relevant
            </button>
          </>
        }
      >
        <p className="text-sm text-on-surface-variant">
          We won&apos;t introduce you to this member again. This also tells us what to look for less often.
        </p>
      </Modal>

      {proposalRecipient && (
        <ProposalFormModal
          open
          recipient={proposalRecipient}
          sender={sender}
          requestsUsed={used}
          requestsTotal={limit.total}
          onClose={() => setProposalRecipient(null)}
          // Refetch: the profile just requested drops out of the results and the allowance goes down.
          onSent={() => {
            setProposalRecipient(null);
            load();
          }}
        />
      )}
    </div>
  );
}
