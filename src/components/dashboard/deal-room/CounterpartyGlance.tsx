"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { normalizeValue } from "@/app/dashboard/profile/page";
import { getFieldOptionConfig } from "@/lib/profile-field-options";
import { getUserRoleDetails, type ProfileField } from "@/services/user.service";
import type { Role } from "@/lib/roles";
import type { DealCounterparty } from "./types";

/** The role's "what they're after" column — same one the profile page reads. */
const INTENT_COLUMN: Partial<Record<Role, string>> = {
  startup: "startup_intent",
  investor: "investor_intent",
  b2b_enterprise: "b2b_intent",
};

/** A field's stored value as display text, with option codes mapped to their labels. */
function displayValue(fields: ProfileField[], columnName: string): string {
  const field = fields.find((f) => f.columnName === columnName);
  if (!field) return "";
  const options = getFieldOptionConfig(columnName)?.options ?? field.options ?? [];
  const normalized = normalizeValue(field);
  return (Array.isArray(normalized) ? normalized : [normalized])
    .filter(Boolean)
    .map((v) => options.find((o) => o.value === v)?.label ?? v)
    .join(", ");
}

interface Glance {
  about: string;
  lookingFor: string;
  basedIn: string;
  vouchedBy: string;
}

/**
 * "<Name> at a glance" card for the conversation's side column: a short description,
 * what they're looking for, where they're based and who vouched for them. Read from the
 * same role-details endpoint the profile page uses; rows with no data are skipped.
 */
export function CounterpartyGlance({ counterparty: cp }: { counterparty: DealCounterparty }) {
  const [glance, setGlance] = useState<Glance | null>(null);
  const firstName = cp.name.split(" ")[0] || cp.name;

  useEffect(() => {
    // roleId 0 / empty companyId = the list row didn't carry them; nothing to look up.
    if (!cp.roleId || !cp.companyId) return;
    let cancelled = false;
    getUserRoleDetails({ userId: cp.userId, roleId: cp.roleId, companyId: cp.companyId })
      .then((profile) => {
        if (cancelled) return;
        const intent = INTENT_COLUMN[cp.role];
        setGlance({
          about: displayValue(profile.fields, "short_bio") || displayValue(profile.fields, "business_description"),
          lookingFor: intent ? displayValue(profile.fields, intent) : "",
          basedIn: displayValue(profile.fields, "city") || cp.city || cp.country || "",
          vouchedBy: profile.vouchedByName ?? "",
        });
      })
      .catch(() => {
        // Non-critical: fall back to what the room list already told us.
        if (!cancelled) setGlance({ about: "", lookingFor: "", basedIn: cp.city || cp.country || "", vouchedBy: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [cp.userId, cp.roleId, cp.companyId, cp.role, cp.city, cp.country]);

  const rows: [string, string][] = glance
    ? ([
        ["Looking for", glance.lookingFor],
        ["Based in", glance.basedIn],
        ["Vouched by", glance.vouchedBy],
      ] as [string, string][]).filter(([, value]) => value)
    : [];

  return (
    <section className="rounded-[14px] border border-[#E3E8EE] bg-white p-5">
      <h3 className="font-headline text-[15px] font-bold tracking-[-0.01em] text-[#1A1F2B]">{firstName} at a glance</h3>

      {glance === null ? (
        <div className="mt-3 space-y-2" aria-hidden>
          <div className="h-3 w-full animate-pulse rounded bg-[#EEF1F5]" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-[#EEF1F5]" />
        </div>
      ) : (
        <>
          {glance.about && <p className="mt-3 line-clamp-4 text-[13px] leading-relaxed text-[#1A1F2B]">{glance.about}</p>}

          {rows.length > 0 && (
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-[#5B6472]">{label}</dt>
                  <dd className="min-w-0 break-words font-medium text-[#1A1F2B]">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}

      <Link
        href={`/dashboard/profile/${cp.userId}?roleId=${cp.roleId}&companyId=${cp.companyId}`}
        className="mt-4 inline-block text-[13px] font-semibold text-primary hover:underline"
      >
        View full profile
      </Link>
    </section>
  );
}
