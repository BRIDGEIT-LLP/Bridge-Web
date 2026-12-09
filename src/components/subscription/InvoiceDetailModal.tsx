"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/modal/Modal";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { getInvoiceDetail, downloadInvoicePdf } from "@/services/subscription.service";
import type { SubscriptionInvoiceDetail } from "@/types/api.types";

interface InvoiceDetailModalProps {
  /** The transaction id whose invoice to show; null means the modal is closed. */
  transactionId: number | null;
  onClose: () => void;
}

const formatInr = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);

// Matches the bordered/white "secondary" action button already used elsewhere
// (e.g. the profile page's BTN_SECONDARY) rather than the shared Button
// component's grey-filled "secondary" variant, to match the App Design
// prototype's outlined, primary-colored Download PDF button.
const DOWNLOAD_BTN =
  "inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-outline-variant bg-surface-container-lowest px-6 font-headline text-base font-bold tracking-tight text-primary transition-colors hover:border-primary hover:bg-primary-container/20 disabled:cursor-not-allowed disabled:opacity-50";

/** Invoice detail dialog — seller, billed-to, line items and a PDF download,
 *  matching the App Design prototype's invoice modal shown from the
 *  Membership screen's "History and invoices" table. */
export function InvoiceDetailModal({ transactionId, onClose }: InvoiceDetailModalProps) {
  const [invoice, setInvoice] = useState<SubscriptionInvoiceDetail | null>(null);
  // Starts true (not false) so the very first render after opening shows the
  // spinner, not a flash of "Couldn't load this invoice" before this effect
  // has had a chance to run.
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (transactionId === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears stale data when the modal closes
      setInvoice(null);
      return;
    }
    // Guards against a slow response from a previous id (or an unmount)
    // overwriting state for whatever id/instance is current by the time it
    // resolves — paired with MembershipScreen mounting this component with
    // `key={openInvoiceId}`, so switching ids always starts a fresh instance.
    let ignore = false;
    setLoading(true);
    getInvoiceDetail(transactionId)
      .then((data) => {
        if (!ignore) setInvoice(data);
      })
      .catch(() => {
        if (!ignore) toast.error("Failed to load the invoice.");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [transactionId]);

  const handleDownload = async () => {
    if (!invoice || transactionId === null) return;
    setDownloading(true);
    try {
      await downloadInvoicePdf(transactionId, invoice.invoice_number);
    } catch {
      toast.error("Failed to download the invoice PDF.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal
      open={transactionId !== null}
      onClose={onClose}
      title={invoice ? `Invoice ${invoice.invoice_number}` : "Invoice"}
      headerClassName="flex shrink-0 items-center justify-between gap-3 p-4 pb-1 sm:gap-4 sm:p-5 sm:pb-1"
      bodyClassName="thin-scrollbar flex-1 overflow-y-auto overscroll-contain p-4 pt-0 sm:p-6 sm:pt-0"
      footer={
        <>
          <button type="button" onClick={handleDownload} disabled={!invoice || downloading} className={DOWNLOAD_BTN}>
            <Icon name="download" size={20} />
            {downloading ? "Downloading…" : "Download PDF"}
          </button>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      {loading ? (
        <div className="flex justify-center py-8">
          <Icon name="progress_activity" size={24} className="animate-spin text-primary" />
        </div>
      ) : !invoice ? (
        <p className="py-4 text-center text-sm text-on-surface-variant">Couldn&apos;t load this invoice.</p>
      ) : (
        <div className="flex flex-col text-sm">
          <p className="text-on-surface-variant">
            {invoice.seller.name}, {invoice.seller.address}
            {invoice.seller.gstin ? ` · GSTIN: ${invoice.seller.gstin}` : ""}
          </p>

          <div className="mt-5 flex flex-col gap-2">
            <div className="flex items-center gap-6">
              <span className="w-24 shrink-0 text-on-surface-variant">Billed to</span>
              <span className="font-semibold text-on-surface">{invoice.billed_to.company_name ?? "—"}</span>
            </div>
            <div className="flex items-center gap-6">
              <span className="w-24 shrink-0 text-on-surface-variant">Description</span>
              <span className="font-semibold text-on-surface">{invoice.description}</span>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2 border-t border-outline-variant/20 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-on-surface-variant">Membership</span>
              <span className="text-on-surface">{formatInr(invoice.base_amount)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-on-surface-variant">
                GST{invoice.gst_percent_applied !== null ? ` (${invoice.gst_percent_applied}%)` : ""}
              </span>
              <span className="text-on-surface">{formatInr(invoice.gst_amount)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-outline-variant/20 pt-2 font-bold text-on-surface">
              <span>Total paid</span>
              <span>{formatInr(invoice.total_amount)}</span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
