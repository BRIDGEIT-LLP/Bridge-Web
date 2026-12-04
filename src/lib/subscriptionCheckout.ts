import { createCheckoutOrder, verifyCheckoutPayment } from "@/services/subscription.service";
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
        ondismiss: () => onSettled?.(),
      },
    });
    rzp.open();
  } catch {
    onError("Failed to start payment. Please try again.");
    onSettled?.();
  }
}
