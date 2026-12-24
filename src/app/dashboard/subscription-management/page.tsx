"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Modal } from "@/components/modal/Modal";
import { AsyncState } from "@/components/ui/AsyncState";
import { TablePager } from "@/components/dashboard/TablePager";
import { useAuth } from "@/components/auth/AuthProvider";
import { isStaffRole } from "@/lib/roles";
import {
  fetchAdminSubscriptions,
  fetchAdminRevenueSummary,
  fetchAdminSubscriptionPlans,
  activateSubscriptionAsAdmin,
  extendTrialAsAdmin,
  fetchAdminReferralCredits,
  forceApplyReferralCredit,
} from "@/services/admin.service";
import type {
  AdminSubscriptionListItem,
  AdminRevenueSummary,
  AdminPlanOption,
  AdminReferralCreditListItem,
} from "@/types/api.types";
import type { ApiError } from "@/lib/axios";

const PAGE_SIZE = 10;

const formatInr = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);

const STATUS_STYLES: Record<string, string> = {
  active: "bg-green-100 text-green-700",
  trial: "bg-blue-100 text-blue-700",
  grace: "bg-red-100 text-red-700",
  suspended: "bg-amber-100 text-amber-700",
  expired: "bg-amber-100 text-amber-700",
  cancelled: "bg-surface-container-high text-on-surface-variant",
  pending: "bg-surface-container-high text-on-surface-variant",
};

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "trial", label: "Trial" },
  { value: "grace", label: "Grace" },
  { value: "suspended", label: "Suspended" },
  { value: "cancelled", label: "Cancelled" },
  { value: "pending", label: "Pending" },
];

function KpiCard({ icon, label, value }: { icon: string; label: string; value: string | number }) {
  return (
    <Card surface="lowest" padding="md" className="flex flex-col items-start gap-3 !p-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
        <Icon name={icon} size={20} className="text-primary" />
      </span>
      <div className="min-w-0 max-w-full">
        <p className="break-words font-headline text-base sm:text-lg font-extrabold leading-none text-on-surface">{value}</p>
        <p className="mt-1 text-xs font-semibold text-on-surface-variant">{label}</p>
      </div>
    </Card>
  );
}

type ActionTarget =
  | { kind: "activate"; subscription: AdminSubscriptionListItem }
  | { kind: "extend-trial"; subscription: AdminSubscriptionListItem }
  | { kind: "force-apply"; credit: AdminReferralCreditListItem };

export default function SubscriptionManagementPage() {
  const router = useRouter();
  const { role, isLoaded } = useAuth();

  const [subscriptions, setSubscriptions] = useState<AdminSubscriptionListItem[]>([]);
  const [revenue, setRevenue] = useState<AdminRevenueSummary | null>(null);
  const [plans, setPlans] = useState<AdminPlanOption[]>([]);
  const [referralCredits, setReferralCredits] = useState<AdminReferralCreditListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const [actionTarget, setActionTarget] = useState<ActionTarget | null>(null);
  const [actionPlanId, setActionPlanId] = useState("");
  const [actionDays, setActionDays] = useState("30");
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isLoaded && !isStaffRole(role)) router.replace("/dashboard");
  }, [isLoaded, role, router]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    Promise.all([
      fetchAdminSubscriptions(),
      fetchAdminRevenueSummary(),
      fetchAdminSubscriptionPlans(),
      fetchAdminReferralCredits(),
    ])
      .then(([subs, rev, planList, credits]) => {
        setSubscriptions(subs);
        setRevenue(rev);
        setPlans(planList);
        setReferralCredits(credits);
      })
      .catch((err: ApiError) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load() sets loading; runs once on mount
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions.filter((s) => {
      if (statusFilter && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (s.userName ?? "").toLowerCase().includes(q) ||
        (s.email ?? "").toLowerCase().includes(q) ||
        (s.organizationName ?? "").toLowerCase().includes(q)
      );
    });
  }, [subscriptions, search, statusFilter]);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const rangeStart = total === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * PAGE_SIZE, total);

  const openAction = (target: ActionTarget) => {
    setActionTarget(target);
    setActionPlanId(plans[0]?.id ? String(plans[0].id) : "");
    setActionDays("30");
    setReason("");
    setReasonError("");
  };
  const closeAction = () => {
    setActionTarget(null);
    setReason("");
    setReasonError("");
  };

  const handleConfirmAction = async () => {
    if (!actionTarget) return;
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setReasonError("A reason is required for this action.");
      return;
    }

    setSaving(true);
    try {
      if (actionTarget.kind === "activate") {
        if (!actionPlanId) {
          setReasonError("Select a plan.");
          setSaving(false);
          return;
        }
        await activateSubscriptionAsAdmin({
          userId: actionTarget.subscription.userId,
          planId: Number(actionPlanId),
          reason: trimmedReason,
        });
        toast.success(`${actionTarget.subscription.userName ?? "Member"}'s membership was activated.`);
      } else if (actionTarget.kind === "extend-trial") {
        if (!actionPlanId) {
          setReasonError("Select a plan.");
          setSaving(false);
          return;
        }
        const days = Number(actionDays);
        if (!days || days <= 0) {
          setReasonError("Enter a valid number of days.");
          setSaving(false);
          return;
        }
        await extendTrialAsAdmin({
          userId: actionTarget.subscription.userId,
          planId: Number(actionPlanId),
          days,
          reason: trimmedReason,
        });
        toast.success(`${actionTarget.subscription.userName ?? "Member"}'s trial was extended.`);
      } else {
        await forceApplyReferralCredit(actionTarget.credit.id, trimmedReason);
        toast.success("Referral credit applied.");
      }
      closeAction();
      load();
    } catch (err) {
      toast.error((err as ApiError).message || "Couldn't complete this action. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!isLoaded || !isStaffRole(role)) return null;

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 md:p-8">
      <div className="mb-6">
        <h1 className="font-headline text-2xl font-extrabold tracking-[-0.02em] text-on-surface md:text-3xl">
          Subscriptions
        </h1>
      </div>

      {revenue && (
        <div className="mb-6 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
          <KpiCard icon="payments" label="Total revenue" value={formatInr(revenue.totalRevenue)} />
          <KpiCard icon="calendar_month" label="This month" value={formatInr(revenue.monthRevenue)} />
          <KpiCard icon="check_circle" label="Active" value={revenue.activeCount} />
          <KpiCard icon="warning" label="Grace / Suspended" value={revenue.graceCount + revenue.suspendedCount} />
          <KpiCard icon="redeem" label="Credits applied" value={revenue.referralCreditsApplied} />
          <KpiCard icon="hourglass_top" label="Credits pending" value={revenue.referralCreditsPending} />
          <KpiCard icon="lock" label="Paywall prompts (month)" value={revenue.paywallPromptsThisMonth} />
        </div>
      )}

      <Card surface="lowest" padding="none" className="mb-6">
        <div className="border-b border-outline/10 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <Input
                placeholder="Search by name, email or organization"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                adornment={<Icon name="search" size={18} />}
              />
            </div>
            <div className="shrink-0 sm:w-48">
              <Select
                aria-label="Status"
                options={STATUS_OPTIONS}
                value={statusFilter}
                onChange={(v) => {
                  setStatusFilter(v);
                  setPage(1);
                }}
                placeholder="All statuses"
              />
            </div>
          </div>
        </div>

        <AsyncState
          loading={loading}
          error={error}
          onRetry={load}
          isEmpty={total === 0}
          emptyIcon="payments"
          emptyText="No subscriptions match these filters."
        >
          <div className="rtable-wrap overflow-x-auto">
            <table className="rtable w-full min-w-[920px] border-separate border-spacing-0 text-left">
              <thead>
                <tr>
                  {["Member", "Plan", "Status", "Renews / ends", "Auto-renew", ""].map((label) => (
                    <th
                      key={label}
                      className="border-b border-outline/10 bg-surface-container-lowest px-5 py-3 text-sm font-bold text-on-surface-variant first:pl-8 last:pr-8 last:text-right"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((s) => (
                  <tr key={s.id} className="group transition-colors hover:bg-surface-container-low [&>td]:border-b [&>td]:border-outline/5 last:[&>td]:border-0">
                    <td data-full="stack" className="px-5 py-4 pl-8">
                      <p className="text-sm font-bold text-on-surface">{s.userName ?? "—"}</p>
                      <p className="truncate text-xs text-on-surface-variant">{s.email ?? s.organizationName ?? "—"}</p>
                    </td>
                    <td data-label="Plan" className="px-5 py-4 text-sm text-on-surface-variant">{s.planName ?? "—"}</td>
                    <td data-label="Status" className="px-5 py-4">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLES[s.status] ?? "bg-surface-container-high text-on-surface-variant"}`}>
                        {s.status}
                      </span>
                    </td>
                    <td data-label="Renews / ends" className="px-5 py-4 text-sm text-on-surface-variant">{s.endDate}</td>
                    <td data-label="Auto-renew" className="px-5 py-4 text-sm text-on-surface-variant">{s.autoRenew ? "On" : "Off"}</td>
                    <td data-full="actions" className="py-4 pr-8 pl-5 text-right">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openAction({ kind: "activate", subscription: s })}
                          className="rounded-lg px-3 py-1.5 text-xs font-bold text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                        >
                          Activate
                        </button>
                        <button
                          type="button"
                          onClick={() => openAction({ kind: "extend-trial", subscription: s })}
                          className="rounded-lg px-3 py-1.5 text-xs font-bold text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                        >
                          Extend trial
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <TablePager
            page={safePage}
            totalPages={totalPages}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            total={total}
            noun="subscriptions"
            onPage={setPage}
          />
        </AsyncState>
      </Card>

      <Card surface="lowest" padding="none">
        <div className="border-b border-outline/10 p-4">
          <h2 className="font-headline text-sm font-bold text-on-surface">Referral credits</h2>
        </div>
        {referralCredits.length === 0 ? (
          <p className="p-6 text-center text-sm text-on-surface-variant">No referral activity yet.</p>
        ) : (
          <div className="rtable-wrap overflow-x-auto">
            <table className="rtable w-full min-w-[760px] border-separate border-spacing-0 text-left">
              <thead>
                <tr>
                  {["Referrer", "Referred", "Code", "Status", ""].map((label) => (
                    <th
                      key={label}
                      className="border-b border-outline/10 bg-surface-container-lowest px-5 py-3 text-sm font-bold text-on-surface-variant first:pl-8 last:pr-8 last:text-right"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {referralCredits.map((c) => (
                  <tr key={c.id} className="group transition-colors hover:bg-surface-container-low [&>td]:border-b [&>td]:border-outline/5 last:[&>td]:border-0">
                    <td data-label="Referrer" className="px-5 py-4 pl-8 text-sm text-on-surface">{c.referrerName ?? "—"}</td>
                    <td data-label="Referred" className="px-5 py-4 text-sm text-on-surface">{c.referredName ?? "—"}</td>
                    <td data-label="Code" className="px-5 py-4 font-mono text-xs text-on-surface-variant">{c.referralCode}</td>
                    <td data-label="Status" className="px-5 py-4">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c.status === "applied" ? "bg-green-100 text-green-700" : "bg-surface-container-high text-on-surface-variant"}`}>
                        {c.status}
                      </span>
                    </td>
                    <td data-full="actions" className="py-4 pr-8 pl-5 text-right">
                      {c.status === "pending" && (
                        <button
                          type="button"
                          onClick={() => openAction({ kind: "force-apply", credit: c })}
                          className="rounded-lg px-3 py-1.5 text-xs font-bold text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                        >
                          Force apply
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

      <Modal
        open={actionTarget !== null}
        onClose={closeAction}
        title={
          actionTarget?.kind === "activate"
            ? "Activate membership"
            : actionTarget?.kind === "extend-trial"
              ? "Extend trial"
              : "Force apply referral credit"
        }
        maxWidthClass="max-w-md"
        bodyClassName="p-6"
        footer={
          <>
            <button
              type="button"
              onClick={closeAction}
              disabled={saving}
              className="flex h-11 items-center rounded-xl px-5 text-sm font-bold text-on-surface-variant transition-colors hover:bg-surface-container disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmAction}
              disabled={saving}
              className="flex h-11 items-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-on-primary transition-colors hover:bg-primary-dim disabled:opacity-50"
            >
              {saving ? "Saving…" : "Confirm"}
            </button>
          </>
        }
      >
        {actionTarget && (
          <div className="space-y-5">
            {actionTarget.kind !== "force-apply" && (
              <>
                <div className="flex items-center gap-3 rounded-xl border border-outline-variant/30 bg-surface-container-low p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-on-surface">{actionTarget.subscription.userName ?? "—"}</p>
                    <p className="truncate text-xs text-on-surface-variant">{actionTarget.subscription.email ?? "—"}</p>
                  </div>
                </div>
                <Select
                  label="Plan"
                  required
                  options={plans.map((p) => ({ value: String(p.id), label: p.planName }))}
                  value={actionPlanId}
                  onChange={setActionPlanId}
                />
                {actionTarget.kind === "extend-trial" && (
                  <Input
                    label="Days"
                    type="number"
                    min={1}
                    value={actionDays}
                    onChange={(e) => setActionDays(e.target.value)}
                  />
                )}
              </>
            )}
            {actionTarget.kind === "force-apply" && (
              <div className="flex items-center gap-3 rounded-xl border border-outline-variant/30 bg-surface-container-low p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-on-surface">{actionTarget.credit.referrerName ?? "—"}</p>
                  <p className="truncate text-xs text-on-surface-variant">
                    Referred {actionTarget.credit.referredName ?? "—"}
                  </p>
                </div>
              </div>
            )}
            <Textarea
              id="subscription-admin-action-reason"
              label="Reason"
              required
              rows={3}
              placeholder="e.g. Approved pilot account per sales team request."
              value={reason}
              error={reasonError}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError) setReasonError("");
              }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
