"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AsyncState } from "@/components/ui/AsyncState";
import { Icon } from "@/components/ui/Icon";
import { Loader } from "@/components/common/loader";
import { useAuth } from "@/components/auth/AuthProvider";
import { isStaffRole, normalizeRole, type Role } from "@/lib/roles";
import { getUserRoleDetails, type ProfileField, type ViewedUserProfile } from "@/services/user.service";
import { normalizeValue } from "@/app/dashboard/profile/page";
import { parseFounders, FoundersList } from "@/components/onboarding/StartupProfileFields";
import { getFieldOptionConfig } from "@/lib/profile-field-options";
import { ConnectionAvatar } from "@/components/dashboard/connections/ConnectionsList";
import { ProposalFormModal } from "@/components/dashboard/connections/ProposalFormModal";
import { PaywallModal } from "@/components/subscription/PaywallModal";
import { useMembershipGate } from "@/lib/useMembershipGate";
import { useSenderIdentity } from "@/components/dashboard/connections/sender-identity";
import { DocumentPreviewModal } from "@/components/onboarding/DocumentPreviewModal";
import { VideoPreviewModal } from "@/components/onboarding/VideoPreviewModal";
import { canSendConnectionRequest, rationaleReasons, roleLabelFor } from "@/lib/connections";
import { profilePhotoKey } from "@/lib/useMyProfilePhoto";
import type { ApiError } from "@/lib/axios";

/** Fields never used on this page — leaked secrets. */
const HIDDEN_FIELDS = new Set(["password"]);

/** Columns whose presence identifies the profile's role (there's no explicit "role"
 *  field in this response). */
const ROLE_SIGNAL_COLUMNS: { columns: string[]; role: Role }[] = [
  { columns: ["business_type", "revenue_band", "b2b_sub_sector", "b2b_intent"], role: "b2b_enterprise" },
  { columns: ["investor_type", "ticket_size_amt_min", "investor_intent"], role: "investor" },
  { columns: ["funding_stage", "startup_intent", "startup_industry_sector"], role: "startup" },
];

function inferRole(fields: ProfileField[]): Role | null {
  const cols = new Set(fields.map((f) => f.columnName));
  const explicit = fields.find((f) => f.columnName === "role");
  if (explicit) return normalizeRole(typeof explicit.value === "string" ? explicit.value : "");
  return ROLE_SIGNAL_COLUMNS.find((s) => s.columns.some((c) => cols.has(c)))?.role ?? null;
}

function fieldValue(fields: ProfileField[], columnName: string): string {
  const f = fields.find((x) => x.columnName === columnName);
  if (!f) return "";
  return typeof f.value === "string" ? f.value : Array.isArray(f.value) ? f.value.join(", ") : "";
}

/** A field's stored value as display text, with option codes mapped to their labels. */
function displayValues(fields: ProfileField[], columnName: string): string[] {
  const field = fields.find((f) => f.columnName === columnName);
  if (!field) return [];
  const options = getFieldOptionConfig(columnName)?.options ?? field.options ?? [];
  const normalized = normalizeValue(field);
  return (Array.isArray(normalized) ? normalized : [normalized])
    .filter(Boolean)
    .map((v) => options.find((o) => o.value === v)?.label ?? v);
}

const displayValue = (fields: ProfileField[], columnName: string): string =>
  displayValues(fields, columnName).join(", ");

/** "10 – 20" from a min/max column pair; a single bound when only one is set. */
function rangeValue(fields: ProfileField[], min: string, max: string, currency?: string): string {
  const range = [displayValue(fields, min), displayValue(fields, max)]
    .filter(Boolean)
    .map((v) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString("en-IN") : v))
    .join(" – ");
  const unit = currency ? displayValue(fields, currency) : "";
  return range && unit ? `${range} ${unit}` : range;
}

/** Designation shown for a member's role on their profile. */
const PROFILE_ROLE_LABEL: Partial<Record<Role, string>> = {
  startup: "Founder",
  investor: "Investor",
  b2b_enterprise: "Business owner",
};
const profileRoleLabel = (role: Role): string => PROFILE_ROLE_LABEL[role] ?? roleLabelFor(role);

type Fact = [label: string, value: string];

/** The role-specific rows of the Details card. */
function roleFacts(fields: ProfileField[], role: Role | null): Fact[] {
  const v = (column: string) => displayValue(fields, column);
  if (role === "startup") {
    return [
      ["Looking for", v("startup_intent")],
      ["Industry", v("startup_industry_sector")],
      ["Stage", v("funding_stage")],
      ["Raising", rangeValue(fields, "funding_ask_amt_min", "funding_ask_amt_max", "funding_currency")],
      ["Funding raised so far", v("funds_raised")],
      ["Team", rangeValue(fields, "team_size_min", "team_size_max")],
    ];
  }
  if (role === "investor") {
    return [
      ["Looking for", v("investor_intent")],
      ["Investor type", v("investor_type")],
      ["Ticket size", rangeValue(fields, "ticket_size_amt_min", "ticket_size_amt_max", "ticket_currency")],
      ["Stages", v("prefrerred_investment_stage") || v("stage_focus")],
      ["Sector preference", v("investor_sector_preference")],
      ["Invests in", v("geographic_investment_preference") || v("geographic_investment_preference_continent")],
      ["Investments to date", v("number_of_investments_to_date")],
      ["Portfolio", v("investor_portfolio_overview")],
    ];
  }
  if (role === "b2b_enterprise") {
    return [
      ["Looking for", v("b2b_intent")],
      ["Business type", v("business_type")],
      ["Industry vertical", v("industry_vertical")],
      ["Revenue", v("revenue_band")],
      ["Years trading", v("years_in_operation")],
      ["MOQ", v("min_order_quantity")],
      ["Export ready", v("export_rediness")],
      ["Products / services", v("products_ervice_Offered")],
      ["Capacity", v("operational_capacity_description")],
    ];
  }
  return [];
}

/** The role's "What they're looking for" free text. */
const NEEDS_COLUMN: Partial<Record<Role, string>> = {
  startup: "use_of_funds",
  investor: "investment_thesis",
  b2b_enterprise: "business_requirements",
};

/** Uploaded files, previewed through the shared modals; the S3 key is never shown. */
const DOCUMENTS: { column: string; label: string }[] = [
  { column: "pitch_deck_certificate", label: "Pitch deck" },
  { column: "incorporation_certificate", label: "Incorporation certificate" },
];

/* Prototype `.card`, `.section-title`, `.btn`, `.tag`. */
const CARD = "flex min-w-0 flex-col gap-[14px] rounded-[14px] border border-[#E3E8EE] bg-white p-5";
const SECTION_TITLE = "font-headline text-base font-bold tracking-[-0.01em] text-[#1A1F2B]";
const BTN =
  "inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-4 text-[13.5px] font-semibold transition-colors disabled:cursor-not-allowed";
const BTN_PRIMARY = `${BTN} border-transparent bg-primary text-white hover:bg-[#0A49B0]`;
const BTN_SECONDARY = `${BTN} border-[#CFD6DF] bg-white text-primary hover:border-primary hover:bg-[#EAF1FC] disabled:border-[#E3E8EE] disabled:text-[#A8BFE8] disabled:hover:bg-white`;
const TAG = "inline-flex rounded-md border border-[#E3E8EE] bg-[#F6F8FA] px-2.5 py-0.5 text-[11.5px] font-medium text-[#5B6472]";
const PREVIEW_LINK = "text-[13px] font-semibold text-primary hover:underline";

/**
 * Read-only member profile (GET /users/role-details), opened from search and from the
 * Connections screen. Laid out like the prototype's member page, with role-specific
 * details. User roles get a main button that follows the connection (request, sent,
 * respond, open deal room); staff (admin / super_admin) can only view.
 * `useSearchParams` requires a Suspense boundary — see UserProfilePage below.
 */
function UserProfilePageContent() {
  const router = useRouter();
  const { role: viewerRole } = useAuth();
  const params = useParams<{ userId: string }>();
  const searchParams = useSearchParams();
  const roleId = Number(searchParams.get("roleId"));
  const companyId = searchParams.get("companyId") ?? undefined;
  const userId = params.userId;
  /** Opened from the Requests or Introductions list — documents and video previews are not offered there. */
  const fromList = ["requests", "introductions"].includes(searchParams.get("from") ?? "");
  // Sent by the Introductions list, where no connection holds the fit and reasons yet.
  const suggestedFit = searchParams.get("fit") ? Number(searchParams.get("fit")) : undefined;
  const suggestedReason = searchParams.get("why") || undefined;
  // The introduction card this page was opened from, so a request sent here is linked to it.
  const suggestionId = searchParams.get("suggestion") || undefined;
  const displayedPosition = Number(searchParams.get("position")) || undefined;
  const canOfferConnect = !isStaffRole(viewerRole);

  const [profile, setProfile] = useState<ViewedUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [proposalOpen, setProposalOpen] = useState(false);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const { hasAccess: hasMembershipAccess, status: membershipStatus } = useMembershipGate();
  const isPastMember = membershipStatus === "grace" || membershipStatus === "suspended";
  /** Document open in the preview modal; null = closed. */
  const [preview, setPreview] = useState<{ s3Key: string; title: string } | null>(null);
  /** Title of the intro video open in the player; null = closed. */
  const [videoTitle, setVideoTitle] = useState<string | null>(null);
  // Deferred until the Connect modal opens — viewing someone else's profile shouldn't
  // cost a fetch of your OWN profile. Module-cached, so reopening is free.
  const { sender } = useSenderIdentity(proposalOpen);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    setProfile(null);
    getUserRoleDetails({ userId, roleId, companyId })
      .then(setProfile)
      .catch((err) => setError((err as ApiError).message ?? "Couldn't load this profile. Please try again."))
      .finally(() => setLoading(false));
  }, [userId, roleId, companyId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() drives loading state
    load();
  }, [load]);

  // De-dupe (the API returns some columns twice) and drop secrets.
  const fields: ProfileField[] = [];
  const seen = new Set<string>();
  for (const f of profile?.fields ?? []) {
    if (HIDDEN_FIELDS.has(f.columnName) || seen.has(f.columnName)) continue;
    seen.add(f.columnName);
    fields.push(f);
  }

  const name = [fieldValue(fields, "first_name"), fieldValue(fields, "last_name")].filter(Boolean).join(" ").trim();
  const company = fieldValue(fields, "organization_name") || fieldValue(fields, "company_name");
  const role = inferRole(fields);
  const v = (column: string) => displayValue(fields, column);
  const city = v("city");
  const meta = [[role ? profileRoleLabel(role) : "", company].filter(Boolean).join(", "), city].filter(Boolean).join(" · ");
  const sectors = displayValues(fields, "primary_sector");
  const about = v("short_bio") || v("business_description");
  const needsColumn = role ? NEEDS_COLUMN[role] : undefined;
  const needs = needsColumn ? v(needsColumn) : "";

  const connectionStatus = profile?.connectionStatus ?? null;
  const connection = profile?.connection ?? null;
  const verification = profile?.verification ?? null;
  const connected = connectionStatus === "ACCEPTED";
  // Contact details show once connected; staff always see them.
  const showContact = connected || !canOfferConnect;

  const allFacts: Fact[] = [
    ["Based in", [city, v("state")].filter(Boolean).join(", ")],
    ["Sectors", sectors.join(", ")],
    ...roleFacts(fields, role),
  ];
  const facts = allFacts.filter(([, value]) => value);
  const email = fieldValue(fields, "company_email");
  const phone = [fieldValue(fields, "country_code"), fieldValue(fields, "mobile_number")].filter(Boolean).join(" ");

  const documents = DOCUMENTS.map((d) => ({ ...d, s3Key: fieldValue(fields, d.column) })).filter((d) => d.s3Key);
  const hasVideo = Boolean(fieldValue(fields, "intro_video"));
  const founderField = fields.find((f) => f.columnName === "founders");
  const founders = founderField ? parseFounders(founderField.value) : [];

  const matchReason = connection?.match_reason ?? suggestedReason;
  const reasons = rationaleReasons(matchReason);
  const matchPercentage = connection?.match_percentage ?? suggestedFit;
  const checks = [...(verification?.numbers ?? []), ...(verification?.documents ?? [])];

  const mainAction = () => {
    if (connected) {
      return connection?.deal_room_id ? (
        <Link href={`/dashboard/deal-room/${connection.deal_room_id}`} className={BTN_SECONDARY}>
          <Icon name="forum" size={16} />
          Open deal room
        </Link>
      ) : null;
    }
    if (canSendConnectionRequest(connectionStatus)) {
      const reopened = connectionStatus === "DECLINED" || connectionStatus === "WITHDRAWN";
      return (
        <>
          {reopened && connection?.deal_room_id && (
            <Link href={`/dashboard/deal-room/${connection.deal_room_id}`} className={BTN_SECONDARY}>
              <Icon name="forum" size={16} />
              Open deal room
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              if (isPastMember) {
                // Already a (lapsed) member — the generic "become a member" paywall copy
                // ("Request introductions is for members") would be wrong here. Send them
                // straight to where they can fix payment/renew instead of pitching membership.
                router.push("/dashboard/subscription");
              } else if (hasMembershipAccess === false) {
                setPaywallOpen(true);
              } else {
                setProposalOpen(true);
              }
            }}
            className={BTN_PRIMARY}
          >
            {reopened ? "Mark interest" : "Request introduction"}
          </button>
        </>
      );
    }
    if (connection && !connection.is_requester) {
      return (
        <Link href="/dashboard/connections" className={BTN_PRIMARY}>
          <Icon name="inbox" size={16} />
          Respond to request
        </Link>
      );
    }
    return (
      <button type="button" disabled className={BTN_SECONDARY}>
        <Icon name="schedule" size={16} />
        Request sent
      </button>
    );
  };

  return (
    <div className="thin-scrollbar h-full overflow-y-auto">
      <div className="flex w-full max-w-[1180px] flex-col px-4 pb-10 pt-4 sm:px-8 sm:pt-5">
        <Link
          href="/dashboard/explore"
          className="mb-1 w-fit text-xs font-semibold text-primary hover:underline"
        >
          Introductions
        </Link>

        <AsyncState
          loading={loading}
          error={error}
          onRetry={load}
          isEmpty={!loading && !error && fields.length === 0}
          emptyIcon="person_off"
          emptyText="No profile data found."
        >
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex min-w-0 flex-col gap-4">
              <div className={CARD}>
                <div className="flex flex-wrap items-start gap-[18px]">
                  <ConnectionAvatar name={name || company} size={84} photoKey={profilePhotoKey(fields)} />
                  <div className="flex min-w-0 flex-1 basis-52 flex-col gap-1.5">
                    <h1 className="flex flex-wrap items-center gap-2 font-headline text-[22px] font-bold tracking-[-0.01em] text-[#1A1F2B]">
                      {name || "Profile"}
                      {verification?.is_kyc_verified && (
                        <span
                          title="KYC verified by Bridge"
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#EAF1FC] px-2 py-0.5 font-body text-[11px] font-semibold leading-normal tracking-normal text-primary"
                        >
                          <Icon name="shield" size={12} />
                          Verified
                        </span>
                      )}
                    </h1>
                    <p className="text-[13px] text-[#5B6472]">{meta}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {role && <span className={TAG}>{profileRoleLabel(role)}</span>}
                      {sectors.map((sector) => (
                        <span key={sector} className={TAG}>
                          {sector}
                        </span>
                      ))}
                    </div>
                  </div>
                  {typeof matchPercentage === "number" && (
                    <div className="flex flex-none flex-col items-end gap-0.5">
                      <b className="font-headline text-[28px] font-bold leading-none tabular-nums text-primary">{matchPercentage}%</b>
                      <span className="text-[11px] text-[#5B6472]">fit</span>
                    </div>
                  )}
                </div>
                {canOfferConnect && <div className="flex flex-wrap items-center gap-2.5">{mainAction()}</div>}
              </div>

              {(about || needs) && (
                <div className={CARD}>
                  {about && (
                    <>
                      <h2 className={SECTION_TITLE}>About</h2>
                      <p className="whitespace-pre-line break-words text-[13.5px]">{about}</p>
                    </>
                  )}
                  {needs && (
                    <>
                      <h2 className={SECTION_TITLE}>What they’re looking for</h2>
                      <p className="whitespace-pre-line break-words text-[13.5px]">{needs}</p>
                    </>
                  )}
                </div>
              )}

              <div className={CARD}>
                <h2 className={SECTION_TITLE}>Details</h2>
                <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[13px]">
                  {facts.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-[#5B6472]">{label}</dt>
                      <dd className="break-words font-medium">{value}</dd>
                    </div>
                  ))}
                  <dt className="text-[#5B6472]">Contact</dt>
                  <dd className="break-words font-medium">
                    {showContact ? (
                      [email, phone].filter(Boolean).join(" · ") || "—"
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#5B6472]">
                        <Icon name="lock" size={12} />
                        Visible to connections
                      </span>
                    )}
                  </dd>
                </dl>
              </div>

              {founders.length > 0 && (
                <div className={CARD}>
                  <h2 className={SECTION_TITLE}>Founders</h2>
                  <FoundersList founders={founders} showLinks={false} />
                </div>
              )}

              {!fromList && (documents.length > 0 || hasVideo) && (
                <div className={CARD}>
                  <h2 className={SECTION_TITLE}>Documents</h2>
                  <ul className="flex flex-col gap-2 text-[13px]">
                    {documents.map((d) => (
                      <li key={d.column} className="flex items-center justify-between gap-3">
                        <span>{d.label}</span>
                        <button type="button" onClick={() => setPreview({ s3Key: d.s3Key, title: d.label })} className={PREVIEW_LINK}>
                          Preview
                        </button>
                      </li>
                    ))}
                    {hasVideo && (
                      <li className="flex items-center justify-between gap-3">
                        <span>Intro video</span>
                        {/* Staff have no video-url permission, so they only see that a video exists. */}
                        {canOfferConnect && (
                          <button type="button" onClick={() => setVideoTitle("Intro video")} className={PREVIEW_LINK}>
                            Preview
                          </button>
                        )}
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              {reasons.length > 0 && (
                <div className={CARD}>
                  <h2 className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#5B6472]">Why we’re introducing you</h2>
                  <ul className="flex flex-col gap-1">
                    {reasons.map((reason) => (
                      <li key={reason} className="flex gap-2 text-[13px]">
                        <Icon name="check" size={13} className="mt-[3px] shrink-0 text-[#1F7A4D]" />
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className={CARD}>
                <h2 className={SECTION_TITLE}>Verification</h2>
                {checks.length > 0 ? (
                  <ul className="flex flex-col gap-2.5">
                    {checks.map((item) => (
                      <li key={item.label} className="flex items-center gap-2.5 text-[13px]">
                        <span
                          aria-hidden="true"
                          className={`grid size-5 shrink-0 place-items-center rounded-full ${
                            item.verified ? "bg-[#1F7A4D] text-white" : "bg-[#FFF4E0] text-[#B26A00]"
                          }`}
                        >
                          <Icon name={item.verified ? "check" : "schedule"} size={11} />
                        </span>
                        <span className="min-w-0 flex-1">{item.label}</span>
                        <span className={`text-[11.5px] font-semibold ${item.verified ? "text-[#1F7A4D]" : "text-[#8A5300]"}`}>
                          {item.verified ? "Verified" : "Not verified"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-[#5B6472]">Verification details are unavailable.</p>
                )}
              </div>
            </div>
          </div>
        </AsyncState>
      </div>

      {canOfferConnect && profile && (
        <ProposalFormModal
          open={proposalOpen}
          onClose={() => setProposalOpen(false)}
          recipient={{
            id: userId,
            roleId,
            companyId,
            name,
            company,
            role,
            rationale: suggestedReason,
            matchPercentage: suggestedFit,
            suggestionId,
            displayedPosition,
          }}
          sender={sender}
          onSent={() => {
            setProposalOpen(false);
            load();
          }}
        />
      )}

      <PaywallModal
        open={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        actionLabel="Request introductions"
        action="request_introduction"
      />

      <DocumentPreviewModal
        s3Key={preview?.s3Key ?? null}
        title={preview?.title}
        onClose={() => setPreview(null)}
      />

      <VideoPreviewModal
        open={videoTitle !== null}
        title={videoTitle ?? undefined}
        target={{ userId, companyId, roleId }}
        onClose={() => setVideoTitle(null)}
      />
    </div>
  );
}

export default function UserProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-16">
          <Loader size="large" />
        </div>
      }
    >
      <UserProfilePageContent />
    </Suspense>
  );
}
