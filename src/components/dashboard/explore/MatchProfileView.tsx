"use client";

import { Icon } from "@/components/ui/Icon";
import { Avatar } from "@/components/ui/Avatar";
import { CompatibilityRing } from "@/components/dashboard/explore/CompatibilityRing";
import {
  ROLE_GRADIENT,
  ROLE_LABEL,
  companyInitials,
  contactLinks,
  prettyTag,
  rationaleReasons,
  roleFacts,
} from "@/lib/explore-format";
import type { ExploreMatch } from "@/types/api.types";

const CARD = "rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 sm:p-6";

/** "Member for 9 days" from the profile's created_at (empty when unknown). */
function memberFor(createdAt?: string | null): string {
  const t = createdAt ? Date.parse(createdAt) : NaN;
  if (Number.isNaN(t)) return "";
  const days = Math.max(Math.floor((Date.now() - t) / 86_400_000), 0);
  if (days < 30) return `Member for ${days} day${days === 1 ? "" : "s"}`;
  const months = Math.floor(days / 30);
  return `Member for ${months} month${months === 1 ? "" : "s"}`;
}

/**
 * Full-page profile view for an Introductions match — breadcrumb, identity header, About,
 * Details and a "Why we're introducing you" side card. Renders only what the Matching Engine
 * returned (`ExploreMatch`); read-only. Replaces the list while open (see ExploreView).
 */
export function MatchProfileView({
  match,
  onBack,
  onRequest,
}: {
  match: ExploreMatch;
  onBack: () => void;
  onRequest: (match: ExploreMatch) => void;
}) {
  const fullName = [match.first_name, match.last_name].filter(Boolean).join(" ").trim() || match.organization_name;
  const location = [match.state?.trim(), match.country].filter(Boolean).join(", ");
  const sectors = match.primary_sector ?? [];
  const reasons = rationaleReasons(match.rationale);
  const member = memberFor(match.created_at);

  const details: { label: string; value: string }[] = [
    ...(location ? [{ label: "Based in", value: location }] : []),
    ...(sectors.length ? [{ label: "Sectors", value: sectors.map(prettyTag).join(", ") }] : []),
    ...roleFacts(match).filter((f) => !(f.label === "Sector" && sectors.length)),
    ...contactLinks(match).map((c) => ({ label: c.label === "Phone" ? "Phone" : c.label, value: c.value })),
  ];

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      {/* Breadcrumb + title */}
      <header>
        <button type="button" onClick={onBack} className="text-xs font-medium text-primary hover:underline">
          Introductions
        </button>
        <h1 className="font-headline text-2xl font-bold text-on-surface">{fullName}</h1>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Identity */}
          <section className={CARD}>
            <div className="flex items-start gap-4">
              <Avatar photoKey={match.profile_photo} alt={fullName} className="size-16 shrink-0 rounded-full sm:size-20">
                <div
                  className={`flex size-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${ROLE_GRADIENT[match.role]} text-2xl font-black text-white sm:size-20`}
                >
                  {companyInitials(fullName)}
                </div>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-headline text-xl font-bold text-on-surface">{fullName}</h2>
                  {match.compatibility >= 80 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      <Icon name="verified_user" size={12} />
                      Verified
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm text-on-surface-variant">
                  {[match.organization_name, match.state?.trim()].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="rounded-md border border-outline-variant/50 px-2 py-0.5 text-xs text-on-surface-variant">
                    {ROLE_LABEL[match.role]}
                  </span>
                  {sectors.map((s) => (
                    <span key={s} className="rounded-md border border-outline-variant/50 px-2 py-0.5 text-xs text-on-surface-variant">
                      {prettyTag(s)}
                    </span>
                  ))}
                </div>
              </div>
              <CompatibilityRing value={match.compatibility} size={56} className="shrink-0 text-primary" />
            </div>
            <button
              type="button"
              onClick={() => onRequest(match)}
              className="mt-4 flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition-transform active:scale-95"
            >
              <Icon name="person_add" size={16} />
              Request introduction
            </button>
          </section>

          {/* About */}
          {match.short_bio && (
            <section className={CARD}>
              <h3 className="font-headline text-base font-bold text-on-surface">About</h3>
              <p className="mt-3 text-sm leading-relaxed text-on-surface">{match.short_bio}</p>
            </section>
          )}

          {/* Details */}
          {details.length > 0 && (
            <section className={CARD}>
              <h3 className="font-headline text-base font-bold text-on-surface">Details</h3>
              <dl className="mt-3 flex flex-col gap-2.5 text-sm">
                {details.map((d) => (
                  <div key={d.label} className="grid grid-cols-[110px_1fr] gap-3">
                    <dt className="text-on-surface-variant">{d.label}</dt>
                    <dd className="min-w-0 break-words font-medium text-on-surface">{d.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>

        {/* Side cards */}
        <aside className="flex flex-col gap-4 self-start">
          {reasons.length > 0 && (
            <section className={CARD}>
              <h3 className="text-[11px] font-bold uppercase tracking-wide text-on-surface-variant">
                Why we&apos;re introducing you
              </h3>
              <ul className="mt-3 flex flex-col gap-2">
                {reasons.map((r) => (
                  <li key={r} className="flex items-start gap-2 text-sm text-on-surface">
                    <Icon name="check" size={16} className="mt-0.5 shrink-0 text-primary" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {member && (
            <section className={CARD}>
              <h3 className="font-headline text-base font-bold text-on-surface">Membership</h3>
              <p className="mt-2 text-xs text-on-surface-variant">{member}</p>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
