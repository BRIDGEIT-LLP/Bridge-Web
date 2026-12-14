"use client";

import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { VerifyCheckoutPaymentData } from "@/types/api.types";

interface PaymentConfirmedScreenProps {
  confirmation: VerifyCheckoutPaymentData;
  /**
   * This screen is itself rendered in place of the Membership screen at
   * /dashboard/subscription, so a plain `href` to that same route is a
   * same-route Link the router treats as a no-op click. A callback instead
   * clears the local "just paid" state so the Membership screen actually
   * shows.
   */
  onViewMembership: () => void;
}

const START_HERE_ITEMS = [
  "Look through your introductions and the reason for each",
  "Request the ones that make sense, with a short note",
  "Answer requests waiting for you",
];

const formatInr = (amount: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);

/** S33 — shown right after a checkout/verify success, confirming the membership is active. */
export function PaymentConfirmedScreen({ confirmation, onViewMembership }: PaymentConfirmedScreenProps) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-12 text-center">
      <Card padding="lg" className="w-full">
        <div className="flex flex-col items-center">
          <div className="flex size-16 items-center justify-center rounded-full bg-green-100 text-green-600">
            <Icon name="check_circle" size={40} filled />
          </div>
          <h1 className="mt-6 font-headline text-2xl font-bold text-on-surface">
            You&apos;re a founding member
          </h1>
          <p className="mt-2 text-sm text-on-surface-variant">
            Your membership is active and renews on{" "}
            <span className="font-semibold text-on-surface">{confirmation.end_date}</span>.
          </p>

          <div className="mt-6 w-full rounded-xl bg-surface-container-low p-5 text-left">
            <p className="font-label text-xs font-bold tracking-wide text-on-surface-variant">
              RECEIPT
            </p>
            <dl className="mt-3 flex flex-col gap-2 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-on-surface-variant">Plan</dt>
                <dd className="font-semibold text-on-surface">{confirmation.plan_name ?? "—"}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-on-surface-variant">Amount paid</dt>
                <dd className="font-semibold text-on-surface">{formatInr(confirmation.amount)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-on-surface-variant">Invoice</dt>
                <dd className="font-semibold text-on-surface">{confirmation.invoice_number ?? "—"}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-on-surface-variant">Renews on</dt>
                <dd className="font-semibold text-on-surface">{confirmation.end_date}</dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 w-full rounded-xl bg-surface-container-low p-5 text-left">
            <p className="font-label text-xs font-bold tracking-wide text-on-surface-variant">
              START HERE
            </p>
            <ul className="mt-3 flex flex-col gap-3">
              {START_HERE_ITEMS.map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm text-on-surface">
                  <Icon name="check" size={18} className="mt-0.5 shrink-0 text-primary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 flex w-full flex-col gap-3 sm:flex-row">
            <Button href="/dashboard/explore" fullWidth>
              See my introductions
            </Button>
            <Button onClick={onViewMembership} variant="secondary" fullWidth>
              Membership details
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
