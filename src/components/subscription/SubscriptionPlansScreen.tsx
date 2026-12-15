"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/input";
import { getSubscriptionPlans, getUserSubscription } from "@/services/subscription.service";
import { getBusinessCheck } from "@/services/user.service";
import { payForSubscriptionPlan } from "@/lib/subscriptionCheckout";
import type { SubscriptionPlan, UserSubscriptionData, VerifyCheckoutPaymentData } from "@/types/api.types";
import { PaymentConfirmedScreen } from "./PaymentConfirmedScreen";
import { MembershipScreen } from "./MembershipScreen";

type PaymentMethod = "upi" | "card" | "netbanking";

const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "netbanking", label: "Net banking" },
];

// A UPI VPA's handle (after the @) is an issuing bank/app code — it never contains a
// dot, unlike an email domain (user@gmail.com) — so this rejects an email typed in by
// mistake without also rejecting a legitimate handle that happens to contain a digit.
const UPI_ID_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9\-]{2,64}$/;

const formatInr = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    amount
  );

// ─── plan card ────────────────────────────────────────────────────────────────

interface PlanCardProps {
  plan: SubscriptionPlan;
  selected: boolean;
  savings: number | null;
  onSelect: () => void;
  disabled?: boolean;
}

function PlanCard({ plan, selected, savings, onSelect, disabled }: PlanCardProps) {
  const isYearly = plan.billing_cycle === "yearly";

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={`relative flex flex-1 flex-col rounded-2xl border p-5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-outline-variant/30 ${
        selected
          ? "border-primary bg-primary-container/40 ring-2 ring-primary/15"
          : "border-outline-variant/30 bg-surface-container-low hover:border-outline-variant/60"
      }`}
    >
      {isYearly && savings !== null && savings > 0 && (
        <span className="absolute top-3 right-3 rounded-full bg-green-100 px-3 py-0.5 text-xs font-semibold text-green-700">
          Save {formatInr(savings)}
        </span>
      )}
      <h3 className="font-headline text-base font-bold text-on-surface">
        {isYearly ? "Annual" : "Monthly"}
      </h3>
      <p className="mt-2 text-2xl font-bold text-on-surface">{formatInr(plan.base_amount)}</p>
      <p className="mt-1 text-sm text-on-surface-variant">
        {isYearly ? "a year + GST, paid upfront." : "a month + GST. Cancel any time."}
      </p>
      {disabled && (
        <p className="mt-2 text-xs font-semibold text-on-surface-variant">You&apos;re already on this plan.</p>
      )}
    </button>
  );
}

// ─── main screen ──────────────────────────────────────────────────────────────

export function SubscriptionPlansScreen() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [currentSubscription, setCurrentSubscription] = useState<UserSubscriptionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [upiId, setUpiId] = useState("");
  const [registeredGstin, setRegisteredGstin] = useState<string | null>(null);
  const [useMyGst, setUseMyGst] = useState(false);
  const [referralCode, setReferralCode] = useState("");
  const [paying, setPaying] = useState(false);
  const [confirmed, setConfirmed] = useState<VerifyCheckoutPaymentData | null>(null);
  // Set when Razorpay reports a declined payment (payment.failed) — shown as a
  // persistent banner instead of a toast (2026-12-14 decision). This is the
  // only feedback a first-time buyer or a suspended "Renew" gets, since
  // neither has a grace banner to fall back on.
  const [paymentFailedMessage, setPaymentFailedMessage] = useState<string | null>(null);
  const [showPicker, setShowPicker] = useState(false);
  // Set when the picker was entered via "Switch to annual and save" — the user
  // already pays monthly, so the monthly option must stay locked out and the
  // yearly plan pre-selected (can't be allowed to re-buy the plan they're on).
  const [lockedToYearly, setLockedToYearly] = useState(false);

  const load = async () => {
    try {
      const [fetchedPlans, subscription] = await Promise.all([
        getSubscriptionPlans(),
        getUserSubscription(),
      ]);
      setPlans(fetchedPlans);
      setCurrentSubscription(subscription);
      const defaultPlan = fetchedPlans.find((p) => p.billing_cycle === "monthly") ?? fetchedPlans[0];
      if (defaultPlan) setSelectedPlanId(defaultPlan.id);
    } catch {
      toast.error("Failed to load membership plans. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // GST on file is a nice-to-have for the "Use my GST" checkbox, not a blocker
    // for the plan picker itself — fetched separately, failures left silent
    // (keeps the checkbox disabled, same as having no GST on file).
    getBusinessCheck()
      .then((res) => {
        if (res.success && res.data?.is_gst_verified && res.data.gst_number) {
          setRegisteredGstin(res.data.gst_number);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trimmedUpiId = upiId.trim();
  const isUpiIdValid = trimmedUpiId === "" || UPI_ID_REGEX.test(trimmedUpiId);
  const upiError = !isUpiIdValid ? "Enter a valid UPI ID, e.g. name@okhdfc — not an email address." : undefined;

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const monthlyPlan = plans.find((p) => p.billing_cycle === "monthly");
  const yearlyPlan = plans.find((p) => p.billing_cycle === "yearly");
  const yearlySavings =
    monthlyPlan && yearlyPlan ? monthlyPlan.base_amount * 12 - yearlyPlan.base_amount : null;

  const payForPlan = async (planId: number) => {
    setPaying(true);
    setPaymentFailedMessage(null);
    await payForSubscriptionPlan(planId, {
      prefill: method === "upi" && upiId ? { vpa: upiId } : {},
      referralCode: referralCode.trim() || undefined,
      onSuccess: (data) => {
        setPaymentFailedMessage(null);
        setConfirmed(data);
      },
      onError: (message) => toast.error(message),
      onPaymentFailed: (message) => setPaymentFailedMessage(message),
      onSettled: () => setPaying(false),
    });
  };

  // Belt-and-suspenders alongside the disabled Monthly card above — the Pay
  // button itself must never charge the locked-out plan, regardless of how
  // selectedPlanId got set (e.g. if a yearly plan were ever missing from
  // `plans`, the disabled card alone wouldn't stop a pay click).
  const isSelectedPlanLockedOut = lockedToYearly && selectedPlan?.billing_cycle === "monthly";

  const handlePay = () => {
    if (!selectedPlan || isSelectedPlanLockedOut) return;
    if (method === "upi" && !isUpiIdValid) return;
    payForPlan(selectedPlan.id);
  };

  // ── render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex min-h-[300px] items-center justify-center">
        <Icon name="progress_activity" size={28} className="animate-spin text-primary" />
      </div>
    );
  }

  if (confirmed) {
    return (
      <PaymentConfirmedScreen
        confirmation={confirmed}
        onViewMembership={() => {
          setConfirmed(null);
          setShowPicker(false);
          setLockedToYearly(false);
          load();
        }}
      />
    );
  }

  if (currentSubscription && !showPicker) {
    return (
      <MembershipScreen
        subscription={currentSubscription}
        onRefresh={() => {
          setShowPicker(false);
          setLockedToYearly(false);
          load();
        }}
        onSwitchPlan={(forcedCycle) => {
          if (forcedCycle === "yearly") {
            const yearly = plans.find((p) => p.billing_cycle === "yearly");
            if (yearly) setSelectedPlanId(yearly.id);
            setLockedToYearly(true);
          } else {
            setLockedToYearly(false);
          }
          setShowPicker(true);
        }}
        onUpdatePayment={() => payForPlan(currentSubscription.plan_id)}
        updatingPayment={paying}
        yearlyPlan={yearlyPlan ?? null}
        yearlySavings={yearlySavings}
        onConfirmSwitchToAnnual={() => {
          if (yearlyPlan) payForPlan(yearlyPlan.id);
        }}
        paymentFailedMessage={paymentFailedMessage}
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-8">
        {currentSubscription ? (
          <button
            type="button"
            disabled={paying}
            onClick={() => {
              setShowPicker(false);
              setLockedToYearly(false);
            }}
            className="text-sm font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
          >
            Membership
          </button>
        ) : (
          <p className="text-sm font-medium text-primary">Membership</p>
        )}
        <h1 className="font-headline text-2xl font-bold text-on-surface">Become a member</h1>
      </div>

      {paymentFailedMessage && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <Icon name="error" size={18} className="mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Payment failed.</span> {paymentFailedMessage}
          </span>
        </div>
      )}

      {currentSubscription && (
        <div className="mb-6 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          {currentSubscription.status === "trial" ? (
            <>
              Your <span className="font-medium">Discovery trial</span> is active until{" "}
              <span className="font-medium">{currentSubscription.end_date}</span>.
            </>
          ) : (
            <>
              <span className="font-medium">{currentSubscription.plan_name}</span> is active until{" "}
              <span className="font-medium">{currentSubscription.end_date}</span>.
            </>
          )}
        </div>
      )}

      {plans.length === 0 ? (
        <p className="text-center text-sm text-on-surface-variant">
          No membership plans are currently available. Please check back later.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Left column: plan choice + payment method */}
          <div className="flex flex-col gap-6 lg:col-span-2">
            <Card padding="md">
              <h2 className="mb-4 font-headline text-sm font-bold text-on-surface">Choose your plan</h2>
              <div className="flex flex-col gap-4 sm:flex-row">
                {plans.map((plan) => {
                  const disabled = lockedToYearly && plan.billing_cycle === "monthly";
                  return (
                    <PlanCard
                      key={plan.id}
                      plan={plan}
                      selected={selectedPlanId === plan.id}
                      savings={yearlySavings}
                      disabled={disabled}
                      onSelect={() => setSelectedPlanId(plan.id)}
                    />
                  );
                })}
              </div>
              {lockedToYearly && (
                <p className="mt-4 text-sm font-medium text-primary">
                  Switching to Annual — your Monthly membership will be replaced once you pay.
                </p>
              )}
              <p className="mt-4 text-sm text-on-surface-variant">
                Founding-member rate. The same for owners, founders and investors.
              </p>
            </Card>

            <Card padding="md">
              <h2 className="mb-4 font-headline text-sm font-bold text-on-surface">How you&apos;ll pay</h2>
              <div className="mb-4 flex gap-2 rounded-xl bg-surface-container-low p-1">
                {PAYMENT_METHODS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setMethod(m.value)}
                    className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                      method === m.value
                        ? "bg-surface-container-lowest text-on-surface shadow-sm"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {method === "upi" && (
                <Input
                  label="UPI ID"
                  placeholder="name@okhdfc"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  error={upiError}
                />
              )}
              {method !== "upi" && (
                <p className="text-sm text-on-surface-variant">
                  You&apos;ll enter your {method === "card" ? "card" : "bank"} details securely in the
                  next step.
                </p>
              )}

              <div className="mt-4">
                <div className="flex items-center justify-between px-1">
                  <label className="font-label text-xs font-bold tracking-wide text-on-surface-variant">
                    GSTIN for the invoice
                  </label>
                  <label className="flex items-center gap-2 text-sm font-medium text-on-surface">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-outline-variant accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                      checked={useMyGst}
                      disabled={!registeredGstin}
                      onChange={(e) => setUseMyGst(e.target.checked)}
                    />
                    Use my GST
                  </label>
                </div>
                <div className="mt-2">
                  <Input
                    placeholder={registeredGstin ? undefined : "No GST on file"}
                    value={useMyGst && registeredGstin ? registeredGstin : ""}
                    readOnly
                  />
                </div>
                <p className="mt-1 px-1 text-xs text-on-surface-variant">
                  Claim input tax credit on your membership.
                </p>
              </div>

              <div className="mt-4">
                <Input
                  label="Referral code"
                  optional
                  placeholder="BRIDGE-NAME-123"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                />
                <p className="mt-1 px-1 text-xs text-on-surface-variant">
                  Were you vouched for? Enter their code and they&apos;ll get a free month.
                </p>
              </div>
            </Card>
          </div>

          {/* Right column: order summary */}
          <div>
            <Card padding="md" className="sticky top-6">
              <h2 className="mb-4 font-headline text-sm font-bold text-on-surface">Summary</h2>
              {selectedPlan ? (
                <>
                  <div className="flex flex-col gap-2 text-sm">
                    <div className="flex justify-between text-on-surface">
                      <span>
                        {selectedPlan.billing_cycle === "yearly" ? "Annual" : "Monthly"} membership
                      </span>
                      <span>{formatInr(selectedPlan.base_amount)}</span>
                    </div>
                    <div className="flex justify-between text-on-surface-variant">
                      <span>GST ({selectedPlan.gst_percent}%)</span>
                      <span>{formatInr(selectedPlan.gst_amount)}</span>
                    </div>
                  </div>
                  <hr className="my-3 border-outline-variant/30" />
                  <div className="flex justify-between font-bold text-on-surface">
                    <span>Total today</span>
                    <span>{formatInr(selectedPlan.total_amount)}</span>
                  </div>
                  <p className="mt-3 text-xs text-on-surface-variant">
                    Renews {selectedPlan.billing_cycle === "yearly" ? "yearly" : "monthly"}. If a
                    payment fails we retry after 24 and 48 hours before anything changes.
                  </p>
                  <Button
                    fullWidth
                    className="mt-4"
                    leadingIcon="lock"
                    disabled={paying || isSelectedPlanLockedOut || (method === "upi" && !isUpiIdValid)}
                    onClick={handlePay}
                  >
                    {paying ? "Processing…" : `Pay ${formatInr(selectedPlan.total_amount)}`}
                  </Button>
                  <p className="mt-2 text-center text-xs text-on-surface-variant">
                    Secured by Razorpay.
                  </p>
                </>
              ) : (
                <p className="text-sm text-on-surface-variant">Select a plan to see the total.</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
