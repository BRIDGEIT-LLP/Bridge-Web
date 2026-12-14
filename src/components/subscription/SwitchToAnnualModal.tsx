"use client";

import { Modal } from "@/components/modal/Modal";
import type { SubscriptionPlan } from "@/types/api.types";

interface SwitchToAnnualModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  confirming: boolean;
  yearlyPlan: SubscriptionPlan;
  /** Yearly base_amount saved vs. paying monthly for a full year. */
  savings: number;
}

const formatInr = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);

/** "Switch to annual?" confirm dialog (S31) — shown before opening Razorpay checkout
 *  for the yearly plan, so the charge and no-partial-refund terms are seen first. */
export function SwitchToAnnualModal({ open, onClose, onConfirm, confirming, yearlyPlan, savings }: SwitchToAnnualModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      closeDisabled={confirming}
      title="Switch to annual?"
      bodyClassName="p-4 pt-0 sm:p-6 sm:pt-0"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={confirming}
            className="inline-flex h-12 items-center justify-center rounded-xl px-6 text-sm font-bold text-primary transition-colors hover:bg-primary-container/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirming}
            className="inline-flex h-12 items-center justify-center rounded-xl bg-primary px-6 text-sm font-bold text-on-primary transition-colors hover:bg-primary-dim disabled:cursor-not-allowed disabled:opacity-50"
          >
            {confirming ? "Processing…" : "Switch to annual"}
          </button>
        </>
      }
    >
      <p className="text-sm text-on-surface-variant">
        <span className="font-semibold text-on-surface">{formatInr(yearlyPlan.base_amount)}</span> a year plus GST,
        billed upfront from your next renewal. That saves{" "}
        <span className="font-semibold text-on-surface">{formatInr(savings)}</span>. Annual plans aren&apos;t
        refunded part-way through.
      </p>
    </Modal>
  );
}
