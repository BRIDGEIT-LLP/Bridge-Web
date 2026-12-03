"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { getInvoices, cancelSubscription } from "@/services/subscription.service";
import type { SubscriptionInvoice, UserSubscriptionData } from "@/types/api.types";
import type { ApiError } from "@/lib/axios";

interface MembershipScreenProps {
  subscription: UserSubscriptionData;
  /** Re-fetch the subscription + switch back to the plan picker (e.g. after cancelling). */
  onRefresh: () => void;
  onSwitchPlan: () => void;
}

const formatInr = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    amount
  );

const INVOICE_STATUS_STYLES: Record<SubscriptionInvoice["status"], string> = {
  success: "bg-green-100 text-green-700",
  pending: "bg-amber-100 text-amber-700",
  failed: "bg-red-100 text-red-700",
  refunded: "bg-surface-container-high text-on-surface-variant",
};

/** S31 — membership/billing screen, shown when the user has an active subscription. */
export function MembershipScreen({ subscription, onRefresh, onSwitchPlan }: MembershipScreenProps) {
  const [invoices, setInvoices] = useState<SubscriptionInvoice[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(true);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        setInvoices(await getInvoices());
      } catch {
        toast.error("Failed to load payment history.");
      } finally {
        setLoadingInvoices(false);
      }
    };
    load();
  }, []);

  const handleCancel = async () => {
    const confirmed = window.confirm(
      `Your membership will stay active until ${subscription.end_date} and won't renew after that. Continue?`
    );
    if (!confirmed) return;

    setCancelling(true);
    try {
      const result = await cancelSubscription();
      if (result.success) {
        toast.success(result.message ?? "Your membership will not renew.");
        onRefresh();
      } else {
        toast.error(result.message ?? "Failed to cancel membership. Please try again.");
      }
    } catch (err) {
      const apiErr = err as ApiError;
      toast.error(apiErr.message ?? "Failed to cancel membership. Please try again.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-8">
        <h1 className="font-headline text-2xl font-bold text-on-surface">Membership</h1>
      </div>

      {subscription.cancel_at_period_end && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Icon name="info" size={18} className="mt-0.5 shrink-0" />
          <span>
            Your membership won&apos;t renew after <span className="font-semibold">{subscription.end_date}</span>.
            You&apos;ll keep full access until then.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card padding="md">
            <div className="flex items-center justify-between">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                  <Icon name="check_circle" size={14} filled /> Active
                </span>
                <h2 className="mt-3 font-headline text-lg font-bold text-on-surface">
                  Founding member — {subscription.plan_name}
                </h2>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-outline-variant/20 pt-5 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                  Renews on
                </p>
                <p className="mt-1 text-sm font-semibold text-on-surface">{subscription.end_date}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">Plan</p>
                <p className="mt-1 text-sm font-semibold text-on-surface">
                  {subscription.billing_cycle === "yearly" ? "Annual" : "Monthly"}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                  Auto-renew
                </p>
                <p className="mt-1 text-sm font-semibold text-on-surface">
                  {subscription.cancel_at_period_end ? "Off" : "On"}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 border-t border-outline-variant/20 pt-5 sm:flex-row">
              {subscription.billing_cycle === "monthly" && (
                <Button variant="secondary" onClick={onSwitchPlan}>
                  Switch to annual and save
                </Button>
              )}
              {!subscription.cancel_at_period_end && (
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={cancelling}
                  className="inline-flex h-12 items-center justify-center rounded-xl px-6 text-sm font-bold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                >
                  {cancelling ? "Cancelling…" : "Cancel membership"}
                </button>
              )}
            </div>
          </Card>

          <Card padding="md">
            <h2 className="mb-4 font-headline text-sm font-bold text-on-surface">History and invoices</h2>
            {loadingInvoices ? (
              <div className="flex justify-center py-8">
                <Icon name="progress_activity" size={24} className="animate-spin text-primary" />
              </div>
            ) : invoices.length === 0 ? (
              <p className="py-4 text-center text-sm text-on-surface-variant">No payments yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                      <th className="pb-2">Date</th>
                      <th className="pb-2">Plan</th>
                      <th className="pb-2">Amount</th>
                      <th className="pb-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => (
                      <tr key={invoice.transaction_id} className="border-t border-outline-variant/10">
                        <td className="py-3 text-on-surface">{invoice.paid_at ?? invoice.created_at}</td>
                        <td className="py-3 text-on-surface">{invoice.plan_name ?? "—"}</td>
                        <td className="py-3 text-on-surface">{formatInr(invoice.amount)}</td>
                        <td className="py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${INVOICE_STATUS_STYLES[invoice.status]}`}
                          >
                            {invoice.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div>
          <Card padding="md">
            <h2 className="mb-4 font-headline text-sm font-bold text-on-surface">Membership includes</h2>
            <ul className="flex flex-col gap-3">
              {subscription.plan_benefits.map((benefit) => (
                <li key={benefit} className="flex items-start gap-2 text-sm text-on-surface">
                  <Icon name="check" size={18} className="mt-0.5 shrink-0 text-primary" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
