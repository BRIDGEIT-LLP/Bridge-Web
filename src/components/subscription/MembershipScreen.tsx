"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { getInvoices, cancelSubscription, reactivateSubscription } from "@/services/subscription.service";
import { fetchConnectionUsage, type ConnectionUsage } from "@/services/connections.service";
import { daysUntil } from "@/lib/subscription-dates";
import { ReferralCard } from "./ReferralCard";
import { InvoiceDetailModal } from "./InvoiceDetailModal";
import { CancelMembershipModal } from "./CancelMembershipModal";
import { SwitchToAnnualModal } from "./SwitchToAnnualModal";
import type { SubscriptionInvoice, SubscriptionPlan, UserSubscriptionData } from "@/types/api.types";
import type { ApiError } from "@/lib/axios";

interface MembershipScreenProps {
  subscription: UserSubscriptionData;
  /** Re-fetch the subscription + switch back to the plan picker (e.g. after cancelling). */
  onRefresh: () => void;
  /**
   * `forcedCycle` is only passed for "Switch to annual and save" — locks the picker to
   * the yearly plan. Every other caller below wraps this as `() => onSwitchPlan()`
   * rather than passing it directly to `onClick` — passing it directly would forward
   * the click event itself as `forcedCycle`, which is truthy and would wrongly lock
   * the picker.
   */
  onSwitchPlan: (forcedCycle?: "yearly") => void;
  /** Re-opens Razorpay checkout for this subscription's existing plan (grace "Update payment" / suspended "Renew"). */
  onUpdatePayment: () => void;
  updatingPayment: boolean;
  /** For the "Switch to annual?" confirm dialog's price/savings copy — null while plans are still loading. */
  yearlyPlan: SubscriptionPlan | null;
  yearlySavings: number | null;
  /** Confirmed "Switch to annual" — pays for the yearly plan directly (skips the full picker, the plan/price is already known). */
  onConfirmSwitchToAnnual: () => void;
  /**
   * Set right after Razorpay reports a declined payment from this screen's
   * "Update payment"/"Renew"/"Change payment" button. No toast (2026-12-14
   * decision) — this banner is the only feedback for a suspended "Renew"
   * attempt, which has no grace banner to fall back on.
   */
  paymentFailedMessage?: string | null;
}

const STATUS_BADGES: Record<UserSubscriptionData["status"], { label: string; className: string; icon: string }> = {
  active: { label: "Active", className: "bg-green-100 text-green-700", icon: "check_circle" },
  grace: { label: "Payment failed", className: "bg-red-100 text-red-700", icon: "lock" },
  suspended: { label: "Ended", className: "bg-amber-100 text-amber-700", icon: "error" },
  pending: { label: "Pending", className: "bg-surface-container-high text-on-surface-variant", icon: "schedule" },
  trial: { label: "Trial", className: "bg-blue-100 text-blue-700", icon: "stars" },
  expired: { label: "Ended", className: "bg-amber-100 text-amber-700", icon: "error" },
  cancelled: { label: "Cancelled", className: "bg-surface-container-high text-on-surface-variant", icon: "cancel" },
};

const formatInr = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    amount
  );

/** "Founding member, monthly" / "Discovery trial" — the wording of the history table. */
function historyPlanLabel(invoice: SubscriptionInvoice): string {
  if (invoice.status === "trial") return "Discovery trial";
  if (!invoice.billing_cycle) return invoice.plan_name ?? "—";
  return `Founding member, ${invoice.billing_cycle === "yearly" ? "annual" : "monthly"}`;
}

const INVOICE_STATUS_STYLES: Record<SubscriptionInvoice["status"], string> = {
  success: "bg-green-100 text-green-700",
  pending: "bg-amber-100 text-amber-700",
  failed: "bg-red-100 text-red-700",
  refunded: "bg-surface-container-high text-on-surface-variant",
  trial: "bg-blue-100 text-blue-700",
  cancelled: "bg-surface-container-high text-on-surface-variant",
};

/** S31 — membership/billing screen, shown when the user has an active subscription. */
export function MembershipScreen({
  subscription,
  onRefresh,
  onSwitchPlan,
  onUpdatePayment,
  updatingPayment,
  yearlyPlan,
  yearlySavings,
  onConfirmSwitchToAnnual,
  paymentFailedMessage,
}: MembershipScreenProps) {
  const [invoices, setInvoices] = useState<SubscriptionInvoice[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [showSwitchAnnualModal, setShowSwitchAnnualModal] = useState(false);
  const [usage, setUsage] = useState<ConnectionUsage | null>(null);
  const [openInvoiceId, setOpenInvoiceId] = useState<number | null>(null);

  // Suppressed only in grace — that banner/badge already explicitly describes
  // a failed payment, so this would be redundant. Suspended is NOT excluded:
  // its own banner ("membership has ended") says nothing about a failed
  // "Renew" attempt, so a suspended user retrying and failing again would
  // otherwise get no feedback at all, same gap as a first-time buyer.
  const showFailedBadge = Boolean(paymentFailedMessage) && subscription.status !== "grace";

  // FRD §3.9 "Expiring Soon": a distinct warning once 3 or fewer days remain
  // on a trial, or 7 or fewer days remain on a paid (non-cancelling)
  // membership — narrower than the always-shown trial banner below, which
  // just states the trial's end date regardless of how close it is.
  const daysRemaining = daysUntil(subscription.end_date);
  const isTrialExpiringSoon =
    subscription.status === "trial" && daysRemaining !== null && daysRemaining <= 3 && daysRemaining >= 0;
  const isActiveExpiringSoon =
    subscription.status === "active" &&
    !subscription.cancel_at_period_end &&
    daysRemaining !== null &&
    daysRemaining <= 7 &&
    daysRemaining >= 0;
  const isExpiringSoon = isTrialExpiringSoon || isActiveExpiringSoon;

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

  useEffect(() => {
    // Best-effort — "requests used" is a nice-to-have stat on this screen,
    // not something that should block the rest of it from rendering.
    fetchConnectionUsage()
      .then(setUsage)
      .catch(() => setUsage(null));
  }, []);

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      const result = await cancelSubscription();
      if (result.success) {
        toast.success(result.message ?? "Your membership will not renew.");
        setShowCancelModal(false);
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

  const handleReactivate = async () => {
    setReactivating(true);
    try {
      const result = await reactivateSubscription();
      if (result.success) {
        toast.success(result.message ?? "Your membership will continue to renew.");
        onRefresh();
      } else {
        toast.error(result.message ?? "Failed to update your membership. Please try again.");
      }
    } catch (err) {
      const apiErr = err as ApiError;
      toast.error(apiErr.message ?? "Failed to update your membership. Please try again.");
    } finally {
      setReactivating(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-8">
        <h1 className="font-headline text-2xl font-bold text-on-surface">Membership</h1>
      </div>

      {/* Suppressed only in grace — see showFailedBadge above. */}
      {showFailedBadge && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <Icon name="error" size={18} className="mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Payment failed.</span> {paymentFailedMessage}
          </span>
        </div>
      )}

      {subscription.status === "grace" && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-3">
            <Icon name="warning" size={18} className="mt-0.5 shrink-0" />
            <span>
              We couldn&apos;t take your payment after two tries. Your deal rooms are read-only until it goes
              through{subscription.grace_period_ends_at ? (
                <>
                  , and your membership pauses on{" "}
                  <span className="font-semibold">{subscription.grace_period_ends_at}</span>
                </>
              ) : null}
              .
            </span>
          </span>
          <Button onClick={onUpdatePayment} disabled={updatingPayment} className="shrink-0">
            {updatingPayment ? "Processing…" : "Update payment"}
          </Button>
        </div>
      )}

      {subscription.status === "suspended" && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-3">
            <Icon name="warning" size={18} className="mt-0.5 shrink-0" />
            <span>Your membership has ended. Your introductions and conversations are saved and read-only.</span>
          </span>
          <Button onClick={onUpdatePayment} disabled={updatingPayment} className="shrink-0">
            {updatingPayment ? "Processing…" : "Renew"}
          </Button>
        </div>
      )}

      {isExpiringSoon && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-3">
            <Icon name="warning" size={18} className="mt-0.5 shrink-0" />
            <span>
              <span className="font-semibold">Expiring soon</span> — your{" "}
              {subscription.status === "trial" ? "Discovery trial" : "membership"}{" "}
              {daysRemaining === 0 ? (
                <>
                  ends <span className="font-semibold">today</span>
                </>
              ) : (
                <>
                  ends in{" "}
                  <span className="font-semibold">
                    {daysRemaining} day{daysRemaining === 1 ? "" : "s"}
                  </span>
                </>
              )}
              , on <span className="font-semibold">{subscription.end_date}</span>.{" "}
              {subscription.status === "trial"
                ? "Become a member to keep full access after it ends."
                : "Renew to avoid losing access."}
            </span>
          </span>
          <Button onClick={() => onSwitchPlan()} className="shrink-0">
            {subscription.status === "trial" ? "Become a member" : "Renew now"}
          </Button>
        </div>
      )}

      {subscription.status === "trial" && !isExpiringSoon && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-3">
            <Icon name="stars" size={18} className="mt-0.5 shrink-0" />
            <span>
              You&apos;re on the Discovery trial, until <span className="font-semibold">{subscription.end_date}</span>.
              Become a member to keep full access after it ends.
            </span>
          </span>
          <Button onClick={() => onSwitchPlan()} className="shrink-0">
            Become a member
          </Button>
        </div>
      )}

      {subscription.status === "active" && subscription.cancel_at_period_end && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-start gap-3">
            <Icon name="info" size={18} className="mt-0.5 shrink-0" />
            <span>
              Your membership ends{" "}
              {daysRemaining === null ? (
                <>on <span className="font-semibold">{subscription.end_date}</span></>
              ) : daysRemaining <= 0 ? (
                <span className="font-semibold">today</span>
              ) : (
                <>
                  in <span className="font-semibold">{daysRemaining} day{daysRemaining === 1 ? "" : "s"}</span>
                </>
              )}
              . You won&apos;t be charged again.
            </span>
          </span>
          <button
            type="button"
            onClick={handleReactivate}
            disabled={reactivating}
            className="shrink-0 rounded-lg bg-surface-container-lowest px-4 py-2 text-center text-xs font-bold text-primary ring-1 ring-inset ring-primary/30 transition-colors hover:bg-primary-container/20 disabled:opacity-50 sm:text-sm"
          >
            {reactivating ? "Updating…" : "Keep my membership"}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card padding="md">
            <div className="flex items-center justify-between">
              <div>
                {/* A non-grace failure (first-time purchase, or a suspended "Renew")
                    borrows grace's "Payment failed" badge look rather than a status
                    badge that doesn't reflect what just happened — the heading below
                    still reflects the real status (Discovery trial/Founding member),
                    since nothing about the subscription itself changed. */}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    showFailedBadge ? STATUS_BADGES.grace.className : STATUS_BADGES[subscription.status].className
                  }`}
                >
                  <Icon name={showFailedBadge ? STATUS_BADGES.grace.icon : STATUS_BADGES[subscription.status].icon} size={14} filled />{" "}
                  {showFailedBadge ? STATUS_BADGES.grace.label : STATUS_BADGES[subscription.status].label}
                </span>
                <h2 className="mt-3 font-headline text-lg font-bold text-on-surface">
                  {subscription.status === "trial" ? "Discovery trial" : `Founding member — ${subscription.plan_name}`}
                </h2>
              </div>
              {(subscription.status === "grace" || subscription.status === "suspended") && (
                <Button onClick={onUpdatePayment} disabled={updatingPayment}>
                  {updatingPayment ? "Processing…" : subscription.status === "grace" ? "Update payment" : "Renew"}
                </Button>
              )}
              {subscription.status === "trial" && <Button onClick={() => onSwitchPlan()}>Become a member</Button>}
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4 border-t border-outline-variant/20 pt-5 sm:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                  {subscription.status === "suspended"
                    ? "Ended on"
                    : subscription.status === "trial"
                      ? "Trial ends"
                      : "Renews on"}
                </p>
                <p className="mt-1 text-sm font-semibold text-on-surface">{subscription.end_date}</p>
                {(subscription.status === "trial" || subscription.status === "active") &&
                  daysRemaining !== null &&
                  daysRemaining >= 0 && (
                    <p className="mt-0.5 text-xs font-semibold text-red-600">
                      {daysRemaining === 0 ? "Ends today" : `${daysRemaining} day${daysRemaining === 1 ? "" : "s"} left`}
                    </p>
                  )}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">Plan</p>
                <p className="mt-1 text-sm font-semibold text-on-surface">
                  {subscription.status === "trial"
                    ? "Trial"
                    : subscription.billing_cycle === "yearly"
                      ? "Annual"
                      : "Monthly"}
                </p>
              </div>
              {usage && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                    Requests used
                  </p>
                  <p className="mt-1 text-sm font-semibold text-on-surface">
                    {usage.requestsUsed} / {usage.requestsLimit}
                  </p>
                </div>
              )}
            </div>

            {subscription.status === "active" && (
              <div className="mt-6 border-t border-outline-variant/20 pt-5">
                {!subscription.cancel_at_period_end && daysRemaining !== null && daysRemaining >= 0 && (
                  <p className="mb-3 text-sm text-on-surface-variant">
                    {daysRemaining === 0
                      ? "Renews today."
                      : `Renews in ${daysRemaining} day${daysRemaining === 1 ? "" : "s"}.`}
                  </p>
                )}
                <div className="flex flex-col gap-3 sm:flex-row">
                  {subscription.billing_cycle === "monthly" && (
                    <Button
                      variant="secondary"
                      disabled={!yearlyPlan || updatingPayment}
                      onClick={() => setShowSwitchAnnualModal(true)}
                    >
                      Switch to annual and save 10%
                    </Button>
                  )}
                  {/* Interim behavior (2026-12-14 decision, see open_points #11): just
                      re-runs checkout for the current plan, same as grace's "Update
                      payment" — there's no saved payment method/mandate yet for this to
                      actually change. Only safe to show within the same early-renewal
                      window the backend allows a same-cycle re-purchase in
                      (createCheckoutOrder's EARLY_RENEWAL_WINDOW_DAYS guard,
                      isActiveExpiringSoon above) — outside that window the backend
                      rejects the order ("already have an active membership on this
                      billing cycle"), and re-running checkout mid-cycle would otherwise
                      charge the card again and push the renewal date forward, which
                      isn't what "change payment" should do. Real saved-method support is
                      a separate, larger feature tracked for later. */}
                  {isActiveExpiringSoon && (
                    <button
                      type="button"
                      onClick={onUpdatePayment}
                      disabled={updatingPayment}
                      className="inline-flex h-12 items-center justify-center rounded-xl px-6 text-sm font-bold text-primary ring-1 ring-inset ring-primary/30 transition-colors hover:bg-primary-container/20 disabled:opacity-50"
                    >
                      {updatingPayment ? "Processing…" : "Change payment"}
                    </button>
                  )}
                  {subscription.cancel_at_period_end ? (
                    <button
                      type="button"
                      onClick={handleReactivate}
                      disabled={reactivating}
                      className="inline-flex h-12 items-center justify-center rounded-xl px-6 text-sm font-bold text-primary ring-1 ring-inset ring-primary/30 transition-colors hover:bg-primary-container/20 disabled:opacity-50"
                    >
                      {reactivating ? "Updating…" : "Keep my membership"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCancelModal(true)}
                      className="inline-flex h-12 items-center justify-center rounded-xl px-6 text-sm font-bold text-red-600 transition-colors hover:bg-red-50"
                    >
                      Cancel membership
                    </button>
                  )}
                </div>
              </div>
            )}
          </Card>

          <Card padding="md">
            <h2 className="mb-4 font-headline text-[15px] font-bold text-on-surface">History and invoices</h2>
            {loadingInvoices ? (
              <div className="flex justify-center py-8">
                <Icon name="progress_activity" size={24} className="animate-spin text-primary" />
              </div>
            ) : invoices.length === 0 ? (
              <p className="py-4 text-center text-sm text-on-surface-variant">No payments yet.</p>
            ) : (
              // Stays a table at every width (scrolls sideways on narrow screens).
              <div className="overflow-x-auto rounded-xl border border-[#E3E8EE]">
                <table className="w-full text-left text-[13px] text-[#1A1F2B]">
                  <thead className="bg-[#F6F8FA]">
                    <tr className="text-xs text-[#5B6472]">
                      <th className="px-3.5 py-3 font-semibold">Plan</th>
                      <th className="px-3.5 py-3 font-semibold">From</th>
                      <th className="px-3.5 py-3 font-semibold">To</th>
                      <th className="px-3.5 py-3 text-right font-semibold">Amount</th>
                      <th className="px-3.5 py-3">
                        <span className="sr-only">Invoice</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* The server lists the trial first; it is the oldest entry, so it goes last. */}
                    {[...invoices].sort((a, b) => Number(a.status === "trial") - Number(b.status === "trial")).map((invoice) => (
                      <tr key={invoice.transaction_id} className="border-t border-[#E3E8EE]">
                        <td className="min-w-[170px] px-3.5 py-3">
                          {historyPlanLabel(invoice)}
                          {invoice.status !== "success" && invoice.status !== "trial" && (
                            <span
                              className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${INVOICE_STATUS_STYLES[invoice.status]}`}
                            >
                              {invoice.status}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3">{invoice.from_date ?? "—"}</td>
                        <td className="whitespace-nowrap px-3.5 py-3">{invoice.to_date ?? "—"}</td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right">
                          {invoice.status === "trial" ? "Free" : formatInr(invoice.amount)}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3">
                          {invoice.invoice_number && (
                            <button
                              type="button"
                              onClick={() => setOpenInvoiceId(invoice.transaction_id)}
                              className="font-semibold text-primary underline-offset-2 hover:underline"
                            >
                              {invoice.invoice_number}
                            </button>
                          )}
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

          <div className="mt-6">
            <ReferralCard />
          </div>
        </div>
      </div>

      {/* key forces a fresh instance per invoice — avoids any chance of stale
          data from a previous invoice flashing before the new one loads. */}
      <InvoiceDetailModal key={openInvoiceId ?? "closed"} transactionId={openInvoiceId} onClose={() => setOpenInvoiceId(null)} />

      <CancelMembershipModal
        open={showCancelModal}
        onClose={() => setShowCancelModal(false)}
        onConfirm={handleConfirmCancel}
        confirming={cancelling}
        endDate={subscription.end_date}
      />

      {yearlyPlan && (
        <SwitchToAnnualModal
          open={showSwitchAnnualModal}
          onClose={() => setShowSwitchAnnualModal(false)}
          onConfirm={() => {
            setShowSwitchAnnualModal(false);
            onConfirmSwitchToAnnual();
          }}
          confirming={updatingPayment}
          yearlyPlan={yearlyPlan}
          savings={yearlySavings ?? 0}
        />
      )}
    </div>
  );
}
