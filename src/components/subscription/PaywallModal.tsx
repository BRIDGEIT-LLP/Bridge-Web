"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/modal/Modal";
import { Icon } from "@/components/ui/Icon";
import { getSubscriptionPlans, logPaywallPrompt } from "@/services/subscription.service";

const MEMBERSHIP_INCLUDES = [
  "Named introductions, each with the reason we made it",
  "Up to 50 introduction requests a month",
  "Private deal rooms with a watermarked document vault",
];

const formatInr = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);

interface PaywallModalProps {
  open: boolean;
  onClose: () => void;
  /** Human label for the gated action, e.g. "Request introductions" — used verbatim
   *  in the title ("{actionLabel} is for members"), matching S39's copy pattern. */
  actionLabel: string;
  /** Machine-readable action key logged to the backend, e.g. "request_introduction". */
  action: string;
}

/**
 * Contextual paywall prompt (S39, FRD §3.5.2) — shown instead of letting a members-only
 * action fail silently. Names the action, explains what membership includes, and is
 * logged for admin reporting every time it's shown.
 */
export function PaywallModal({ open, onClose, actionLabel, action }: PaywallModalProps) {
  const router = useRouter();
  const [monthlyPrice, setMonthlyPrice] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    logPaywallPrompt(action).catch(() => {
      // Logging is best-effort — never block the prompt itself from showing.
    });
    getSubscriptionPlans()
      .then((plans) => {
        const monthly = plans.find((p) => p.billing_cycle === "monthly");
        if (monthly) setMonthlyPrice(monthly.base_amount);
      })
      .catch(() => {
        // Price line is a nice-to-have here — the modal still works without it.
      });
  }, [open, action]);

  return (
    <Modal open={open} onClose={onClose} title={`${actionLabel} is for members`} maxWidthClass="max-w-md" bodyClassName="p-6">
      <div className="space-y-5">
        <p className="text-sm text-on-surface-variant">
          Your Discovery trial shows you what&apos;s waiting. Become a member to {actionLabel.toLowerCase()},
          see full profiles and open deal rooms.
        </p>

        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">Membership includes</p>
          <ul className="mt-2 flex flex-col gap-2">
            {MEMBERSHIP_INCLUDES.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-on-surface">
                <Icon name="check" size={18} className="mt-0.5 shrink-0 text-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {monthlyPrice !== null && (
          <p className="text-sm text-on-surface-variant">
            <span className="font-bold text-on-surface">{formatInr(monthlyPrice)} a month</span> founding-member
            rate, plus GST
          </p>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 flex-1 items-center justify-center rounded-xl px-5 text-sm font-bold text-on-surface-variant transition-colors hover:bg-surface-container"
          >
            Keep exploring
          </button>
          <button
            type="button"
            onClick={() => router.push("/dashboard/subscription")}
            className="flex h-11 flex-1 items-center justify-center rounded-xl bg-primary px-5 text-sm font-bold text-on-primary transition-colors hover:bg-primary-dim"
          >
            Become a member
          </button>
        </div>
      </div>
    </Modal>
  );
}
