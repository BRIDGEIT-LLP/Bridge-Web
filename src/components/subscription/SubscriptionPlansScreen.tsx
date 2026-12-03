"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/input";
import {
  getSubscriptionPlans,
  createCheckoutOrder,
  verifyCheckoutPayment,
  getUserSubscription,
} from "@/services/subscription.service";
import type {
  SubscriptionPlan,
  UserSubscriptionData,
  VerifyCheckoutPaymentData,
} from "@/types/api.types";
import type { ApiError } from "@/lib/axios";
import { PaymentConfirmedScreen } from "./PaymentConfirmedScreen";
import { MembershipScreen } from "./MembershipScreen";

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => { open: () => void };
  }
}

type PaymentMethod = "upi" | "card" | "netbanking";

const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "netbanking", label: "Net banking" },
];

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
}

function PlanCard({ plan, selected, savings, onSelect }: PlanCardProps) {
  const isYearly = plan.billing_cycle === "yearly";

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`relative flex flex-1 flex-col rounded-2xl border p-5 text-left transition-all ${
        selected
          ? "border-primary bg-primary-container/40 ring-2 ring-primary/15"
          : "border-outline-variant/30 bg-surface-container-low hover:border-outline-variant/60"
      }`}
    >
      {isYearly && savings !== null && savings > 0 && (
        <span className="absolute -top-3 right-4 rounded-full bg-green-600 px-3 py-0.5 text-xs font-semibold text-white">
          Save {formatInr(savings)}
        </span>
      )}
      <div className="flex items-center justify-between">
        <h3 className="font-headline text-base font-bold text-on-surface">
          {isYearly ? "Annual" : "Monthly"}
        </h3>
        <Icon
          name={selected ? "check_circle" : "radio_button_unchecked"}
          size={22}
          className={selected ? "text-primary" : "text-outline-variant"}
        />
      </div>
      <p className="mt-2 text-2xl font-bold text-on-surface">{formatInr(plan.base_amount)}</p>
      <p className="mt-1 text-sm text-on-surface-variant">
        {isYearly ? "a year + GST, paid upfront." : "a month + GST. Cancel any time."}
      </p>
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
  const [gstin, setGstin] = useState("");
  const [paying, setPaying] = useState(false);
  const [confirmed, setConfirmed] = useState<VerifyCheckoutPaymentData | null>(null);
  const [showPicker, setShowPicker] = useState(false);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const monthlyPlan = plans.find((p) => p.billing_cycle === "monthly");
  const yearlyPlan = plans.find((p) => p.billing_cycle === "yearly");
  const yearlySavings =
    monthlyPlan && yearlyPlan ? monthlyPlan.base_amount * 12 - yearlyPlan.base_amount : null;

  const handlePay = async () => {
    if (!selectedPlan) return;

    if (typeof window === "undefined" || !window.Razorpay) {
      toast.error("Payment gateway is still loading. Please try again in a moment.");
      return;
    }

    setPaying(true);
    try {
      const orderResult = await createCheckoutOrder({ plan_id: selectedPlan.id });
      if (!orderResult.success || !orderResult.data) {
        toast.error(orderResult.message ?? "Failed to start payment. Please try again.");
        setPaying(false);
        return;
      }
      const order = orderResult.data;

      const rzp = new window.Razorpay({
        key: order.key_id,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: "Bridge",
        description: order.plan_name,
        prefill: method === "upi" && upiId ? { vpa: upiId } : {},
        method: { upi: 1, card: 1, netbanking: 1 },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyResult = await verifyCheckoutPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (verifyResult.success && verifyResult.data) {
              setConfirmed(verifyResult.data);
            } else {
              toast.error(verifyResult.message ?? "Payment verification failed. Please contact support.");
            }
          } catch (err) {
            const apiErr = err as ApiError;
            toast.error(apiErr.message ?? "Payment verification failed. Please contact support.");
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: () => setPaying(false),
        },
      });
      rzp.open();
    } catch (err) {
      const apiErr = err as ApiError;
      toast.error(apiErr.message ?? "Failed to start payment. Please try again.");
      setPaying(false);
    }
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
    return <PaymentConfirmedScreen confirmation={confirmed} />;
  }

  if (currentSubscription && !showPicker) {
    return (
      <MembershipScreen
        subscription={currentSubscription}
        onRefresh={() => {
          setShowPicker(false);
          load();
        }}
        onSwitchPlan={() => setShowPicker(true)}
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-8">
        <h1 className="font-headline text-2xl font-bold text-on-surface">Become a member</h1>
        <p className="mt-1 text-sm text-on-surface-variant">
          Founding-member rate. The same for owners, founders and investors.
        </p>
      </div>

      {currentSubscription && (
        <div className="mb-6 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          <span className="font-medium">{currentSubscription.plan_name}</span> is active until{" "}
          <span className="font-medium">{currentSubscription.end_date}</span>.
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
                {plans.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    selected={selectedPlanId === plan.id}
                    savings={yearlySavings}
                    onSelect={() => setSelectedPlanId(plan.id)}
                  />
                ))}
              </div>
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
                />
              )}
              {method !== "upi" && (
                <p className="text-sm text-on-surface-variant">
                  You&apos;ll enter your {method === "card" ? "card" : "bank"} details securely in the
                  next step.
                </p>
              )}

              <div className="mt-4">
                <Input
                  label="GSTIN for the invoice"
                  optional
                  placeholder="27AABCU9603R1ZM"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                />
                <p className="mt-1 px-1 text-xs text-on-surface-variant">
                  Claim input tax credit on your membership.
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
                    disabled={paying}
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
