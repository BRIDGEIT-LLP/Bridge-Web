import { createCheckoutOrder, verifyCheckoutPayment, markCheckoutFailed } from "@/services/subscription.service";
import type { VerifyCheckoutPaymentData } from "@/types/api.types";

/**
 * Opens Razorpay Checkout.js for the given plan — shared by the S32 plan picker's
 * "Pay" button and anywhere else that needs to (re)trigger a payment for an existing
 * plan, e.g. the grace-period "Update payment" / suspended "Renew" actions on the
 * Membership screen and the Deal Room read-only banner (S40/S41).
 */
export async function payForSubscriptionPlan(
  planId: number,
  { onSuccess, onError, onSettled, prefill, referralCode }: {
    onSuccess: (data: VerifyCheckoutPaymentData) => void;
    onError: (message: string) => void;
    onSettled?: () => void;
    prefill?: Record<string, unknown>;
    referralCode?: string;
  }
): Promise<void> {
  if (typeof window === "undefined" || !window.Razorpay) {
    onError("Payment gateway is still loading. Please try again in a moment.");
    onSettled?.();
    return;
  }

  try {
    const orderResult = await createCheckoutOrder({
      plan_id: planId,
      ...(referralCode ? { referral_code: referralCode } : {}),
    });
    if (!orderResult.success || !orderResult.data) {
      onError(orderResult.message ?? "Failed to start payment. Please try again.");
      onSettled?.();
      return;
    }
    const order = orderResult.data;
    // Tracks whether this order already got a markCheckoutFailed/success outcome,
    // so ondismiss — which still fires after Checkout.js shows its own failure
    // screen and the user closes it — skips sending a second, redundant
    // markCheckoutFailed call for the same order (it still always calls
    // onSettled below, regardless of this flag). The backend's markFailed is
    // verified idempotent (status-guarded update, tested directly), so a
    // redundant call would be harmless anyway — this is purely to avoid the
    // extra network request, not a correctness requirement.
    let settled = false;

    const rzp = new window.Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      name: "Bridge",
      description: order.plan_name,
      prefill: prefill ?? {},
      method: { upi: 1, card: 1, netbanking: 1 },
      handler: async (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => {
        settled = true;
        try {
          const verifyResult = await verifyCheckoutPayment({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          });
          if (verifyResult.success && verifyResult.data) {
            onSuccess(verifyResult.data);
          } else {
            onError(verifyResult.message ?? "Payment verification failed. Please contact support.");
          }
        } catch {
          onError("Payment verification failed. Please contact support.");
        } finally {
          onSettled?.();
        }
      },
      modal: {
        ondismiss: () => {
          if (!settled) {
            settled = true;
            markCheckoutFailed(order.order_id, "Cancelled by user").catch(() => {});
          }
          onSettled?.();
        },
      },
    });

    // Razorpay's own event for an actual declined/failed payment attempt inside
    // the checkout modal (e.g. a declined card) — distinct from ondismiss, which
    // only covers the user closing the modal. Without this, a genuinely failed
    // attempt stayed at "pending" until (if ever) the server-side webhook landed.
    // Deliberately does NOT call onSettled here — Checkout.js keeps the modal
    // open after this event so the user can retry with another method; settling
    // (e.g. re-enabling the page's own "Pay" button) only happens once the modal
    // actually closes, via ondismiss below or a subsequent successful handler.
    rzp.on("payment.failed", (response: unknown) => {
      settled = true;
      const error = (response as { error?: { description?: string; reason?: string } })?.error;
      markCheckoutFailed(order.order_id, error?.description || error?.reason, true).catch(() => {});
      // Deliberately no onError/toast here (product decision) — Checkout.js's own
      // in-modal failure screen is the only feedback for this event, by design.
      // Persistent state (the grace-period banner/badge, once escalation kicks in)
      // covers the rest. This applies even to a first-time buyer or a suspended
      // "Renew" attempt with no such banner yet — confirmed acceptable, no toast
      // wanted for any payment.failed case.
    });

    rzp.open();
  } catch {
    onError("Failed to start payment. Please try again.");
    onSettled?.();
  }
}
