"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { getReferralOverview } from "@/services/subscription.service";
import { copyToClipboard } from "@/lib/clipboard";
import { avatarColorClass } from "@/components/dashboard/home/avatar-color";
import { companyInitials } from "@/lib/explore-format";
import type { ReferralOverviewData } from "@/types/api.types";

/**
 * "Vouch for someone" card (S41 right rail, FRD §3.7) — the Membership screen's
 * fuller version of the Home dashboard's VouchWidget: always-visible code +
 * copy button, plus the full list of everyone referred so far with status.
 */
export function ReferralCard() {
  const [data, setData] = useState<ReferralOverviewData | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getReferralOverview()
      .then(setData)
      .catch(() => setData(null));
  }, []);

  const handleCopy = async () => {
    if (!data) return;
    const succeeded = await copyToClipboard(data.referral_code);
    if (succeeded) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error("Couldn't copy the code. Please select and copy it manually.");
    }
  };

  if (!data) return null;

  return (
    <Card padding="md">
      <h2 className="font-headline text-sm font-bold text-on-surface">Vouch for someone</h2>
      <p className="mt-1.5 text-xs text-on-surface-variant">
        Share your code with someone who belongs here. When they become a member, your next
        month is free.
      </p>

      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-surface-container px-3 py-2.5">
        <span className="truncate font-mono text-sm font-bold tracking-wide text-on-surface">
          {data.referral_code}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          <Icon name={copied ? "check" : "content_copy"} size={14} />
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      {data.referred.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3 border-t border-outline-variant/20 pt-3">
          {data.referred.map((person, index) => (
            <li key={`${person.name}-${index}`} className="flex items-center gap-3">
              <div
                className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarColorClass(person.name)}`}
              >
                {companyInitials(person.name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-on-surface">{person.name}</p>
                <p className="truncate text-xs text-on-surface-variant">
                  {person.organization_name ? `${person.organization_name} · ` : ""}
                  {person.date}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  person.status === "applied"
                    ? "bg-green-100 text-green-700"
                    : "bg-surface-container-high text-on-surface-variant"
                }`}
              >
                {person.status === "applied" ? "Member · credit applied" : "Applied"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
