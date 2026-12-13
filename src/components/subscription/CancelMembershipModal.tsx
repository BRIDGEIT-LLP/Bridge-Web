"use client";

import { Modal } from "@/components/modal/Modal";

interface CancelMembershipModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  confirming: boolean;
  /** "dd MMM yyyy" — access continues until this date (Interpretation A, no proration). */
  endDate: string;
}

/** "Cancel your membership?" confirm dialog (S31) — replaces the native window.confirm. */
export function CancelMembershipModal({ open, onClose, onConfirm, confirming, endDate }: CancelMembershipModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      closeDisabled={confirming}
      title="Cancel your membership?"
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
            className="inline-flex h-12 items-center justify-center rounded-xl bg-red-600 px-6 text-sm font-bold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {confirming ? "Cancelling…" : "Cancel membership"}
          </button>
        </>
      }
    >
      <p className="text-sm text-on-surface-variant">
        You keep full access until <span className="font-semibold text-on-surface">{endDate}</span>. After that your
        rooms and conversations stay saved and read-only, and you can come back any time.
      </p>
    </Modal>
  );
}
