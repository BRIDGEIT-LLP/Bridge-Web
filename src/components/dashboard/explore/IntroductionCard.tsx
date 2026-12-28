"use client";

import { Icon } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import {
  ROLE_GRADIENT,
  companyInitials,
  formatLocation,
  introSummary,
  matchIntent,
  prettyTag,
  rationaleReasons,
} from "@/lib/explore-format";
import { useShownOnce } from "@/lib/useShownOnce";
import type { ExploreMatch } from "@/types/api.types";

/**
 * One match rendered as an "introduction" card: identity + fit score, bio, sector/intent
 * tags, the rule-based reasons we're suggesting them, and the actions.
 */
export function IntroductionCard({
  match,
  liked,
  onShown,
  onConnect,
  onViewProfile,
  onSkip,
  onLike,
  onFlag,
}: {
  match: ExploreMatch;
  liked: boolean;
  /** The card has really been on screen, not just rendered. */
  onShown: (match: ExploreMatch) => void;
  onConnect: (match: ExploreMatch) => void;
  onViewProfile: (match: ExploreMatch) => void;
  onSkip: (match: ExploreMatch) => void;
  onLike: (match: ExploreMatch) => void;
  onFlag: (match: ExploreMatch) => void;
}) {
  const fullName = [match.first_name, match.last_name].filter(Boolean).join(" ").trim();
  const title = fullName || match.organization_name;
  const location = [match.state, match.country].filter(Boolean).join(", ") || formatLocation(match.country, match.continent);
  const summary = introSummary(match);
  const intent = matchIntent(match);
  const sectors = (match.primary_sector ?? []).slice(0, 3);
  const reasons = rationaleReasons(match.rationale);
  const shownRef = useShownOnce<HTMLElement>(() => onShown(match));

  return (
    <article ref={shownRef} className="flex flex-col rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5">
      {/* Header: avatar · identity · fit */}
      <div className="flex items-start gap-3">
        <Avatar photoKey={match.profile_photo} alt={title} className="size-10 shrink-0 rounded-full">
          <div
            className={`flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${ROLE_GRADIENT[match.role]} text-sm font-bold text-white`}
          >
            {companyInitials(title)}
          </div>
        </Avatar>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <h3 className="truncate font-headline text-base font-semibold text-on-surface">{title}</h3>
            {/* Every suggested profile has passed KYC (the engine only returns approved companies). */}
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-container/60 px-2 py-0.5 text-[10px] font-semibold text-on-primary-container">
              <Icon name="verified_user" size={12} />
              Verified
            </span>
          </div>
          <p className="truncate text-xs text-on-surface-variant">
            {[match.organization_name !== title ? match.organization_name : null, location]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
          {summary && <p className="truncate text-xs text-on-surface-variant">{summary}</p>}
        </div>

        <div className="shrink-0 text-right">
          <div className="font-headline text-2xl font-bold leading-none text-primary">{match.compatibility}%</div>
          <div className="mt-0.5 text-[10px] text-on-surface-variant">fit</div>
        </div>
      </div>

      {match.short_bio && <p className="mt-3 line-clamp-2 text-sm text-on-surface">{match.short_bio}</p>}

      {/* Tags */}
      {(sectors.length > 0 || intent) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {sectors.map((sector) => (
            <span
              key={sector}
              className="rounded-md border border-outline-variant/40 bg-surface-container-lowest px-2 py-1 text-xs text-on-surface-variant"
            >
              {prettyTag(sector)}
            </span>
          ))}
          {intent && (
            <span className="rounded-md bg-primary-container/60 px-2 py-1 text-xs font-medium text-on-primary-container">
              {prettyTag(intent)}
            </span>
          )}
        </div>
      )}

      {/* Why we're introducing you */}
      {reasons.length > 0 && (
        <div className="mt-3 rounded-xl bg-surface-container-low p-3">
          <h4 className="mb-2 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
            Why we&apos;re introducing you
          </h4>
          <ul className="flex flex-col gap-1.5">
            {reasons.map((reason) => (
              <li key={reason} className="flex items-start gap-2 text-xs text-on-surface">
                <Icon name="check" size={14} className="mt-px shrink-0 text-primary" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Actions */}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <button
          type="button"
          onClick={() => onConnect(match)}
          className="flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary transition-transform active:scale-95"
        >
          <Icon name="person_add" size={15} className="shrink-0" />
          Request introduction
        </button>
        <button
          type="button"
          onClick={() => onViewProfile(match)}
          className="whitespace-nowrap rounded-lg border border-outline-variant/50 px-3.5 py-2 text-xs font-semibold text-on-surface transition-colors hover:bg-surface-container"
        >
          View profile
        </button>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => onLike(match)}
            aria-label="Like"
            aria-pressed={liked}
            title="Like"
            className={`flex items-center rounded-lg p-2 transition-colors hover:bg-surface-container ${liked ? "text-primary" : "text-on-surface-variant"}`}
          >
            <Icon name="favorite" size={18} filled={liked} />
          </button>
          <button
            type="button"
            onClick={() => onSkip(match)}
            className="flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-on-surface-variant transition-colors hover:bg-surface-container"
          >
            <Icon name="close" size={14} />
            Skip
          </button>
          <button
            type="button"
            onClick={() => onFlag(match)}
            aria-label="Not relevant"
            title="Not relevant"
            className="flex items-center rounded-lg p-2 text-on-surface-variant transition-colors hover:bg-surface-container hover:text-error"
          >
            <Icon name="flag" size={18} />
          </button>
        </div>
      </div>
    </article>
  );
}
