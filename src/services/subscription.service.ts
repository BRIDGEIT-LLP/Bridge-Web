import { api } from "@/lib/axios";
import { API_ENDPOINTS } from "@/config/constant";
import type {
  SubscriptionPlan,
  SubscriptionPlansResponse,
  CreateCheckoutOrderPayload,
  CreateCheckoutOrderResponse,
  VerifyCheckoutPaymentPayload,
  VerifyCheckoutPaymentResponse,
  UserSubscriptionData,
  UserSubscriptionResponse,
  SubscriptionInvoice,
  SubscriptionInvoicesResponse,
  SubscriptionInvoiceDetail,
  SubscriptionInvoiceDetailResponse,
  CancelSubscriptionResponse,
  ReactivateSubscriptionResponse,
  ReferralOverviewData,
  ReferralOverviewResponse,
} from "@/types/api.types";
import type { ApiError } from "@/lib/axios";

/**
 * Fetch all active subscription plans.
 * GET /api/v1/subscriptions/plans
 *
 * Each plan includes server-calculated billing_cycle, GST-inclusive pricing,
 * and a valid_till_preview date (today + validity_days) so the UI renders
 * everything directly without client-side math.
 */
export async function getSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const { data } = await api.get<SubscriptionPlansResponse>(
    API_ENDPOINTS.SUBSCRIPTION_PLANS
  );
  return data.data ?? [];
}

/**
 * Create a Razorpay order for the given plan.
 * POST /api/v1/subscriptions/checkout/order  —  body: { plan_id }
 *
 * Creates a pending subscription + transaction pair server-side and returns
 * everything Razorpay Checkout.js needs (order_id, amount, key_id).
 */
export async function createCheckoutOrder(
  payload: CreateCheckoutOrderPayload
): Promise<CreateCheckoutOrderResponse> {
  const { data } = await api.post<CreateCheckoutOrderResponse>(
    API_ENDPOINTS.SUBSCRIPTION_CHECKOUT_ORDER,
    payload
  );
  return data;
}

/**
 * Mark a still-pending checkout as failed — called when Checkout.js reports a
 * failed payment attempt or the user closes the modal without paying, so the
 * transaction doesn't sit at "pending" in invoice history waiting on a
 * webhook that may never arrive.
 * POST /api/v1/subscriptions/checkout/fail  —  body: { razorpay_order_id, reason?, attempted?, razorpay_payment_id? }
 * Fire-and-forget from the caller — failures here should never block the UI.
 *
 * `attempted` distinguishes a genuine declined/failed payment attempt
 * (Razorpay's own payment.failed event) from the user closing the modal
 * without trying to pay at all — only the former should notify the user and
 * count toward the grace-period failure escalation (FRD §3.4) server-side.
 *
 * `razorpayPaymentId` comes from that same payment.failed event
 * (response.error.metadata.payment_id) — Razorpay does attach a payment id to
 * a declined attempt, unlike a bare modal dismiss, which never had one.
 */
export async function markCheckoutFailed(
  razorpayOrderId: string,
  reason?: string,
  attempted?: boolean,
  razorpayPaymentId?: string
): Promise<void> {
  await api.post(API_ENDPOINTS.SUBSCRIPTION_CHECKOUT_FAIL, {
    razorpay_order_id: razorpayOrderId,
    reason,
    attempted: !!attempted,
    razorpay_payment_id: razorpayPaymentId || undefined,
  });
}

/**
 * Verify a completed Razorpay payment and activate the subscription.
 * POST /api/v1/subscriptions/checkout/verify
 *
 * Body is exactly the response object Razorpay Checkout.js's handler
 * callback provides on successful payment.
 */
export async function verifyCheckoutPayment(
  payload: VerifyCheckoutPaymentPayload
): Promise<VerifyCheckoutPaymentResponse> {
  const { data } = await api.post<VerifyCheckoutPaymentResponse>(
    API_ENDPOINTS.SUBSCRIPTION_CHECKOUT_VERIFY,
    payload
  );
  return data;
}

/**
 * Fetch the authenticated user's currently active subscription.
 * GET /api/v1/subscriptions/my
 *
 * Returns null only on 404 (user has no active subscription — a normal state).
 * All other errors (network failures, 5xx, etc.) are re-thrown so the caller
 * can surface them to the user rather than silently rendering "no active plan".
 */
export async function getUserSubscription(): Promise<UserSubscriptionData | null> {
  try {
    const { data } = await api.get<UserSubscriptionResponse>(
      API_ENDPOINTS.SUBSCRIPTION_MY
    );
    return data.data ?? null;
  } catch (err) {
    const apiErr = err as ApiError;
    if (apiErr.status === 404) return null;
    throw err;
  }
}

/**
 * Fetch the authenticated user's full payment/invoice history.
 * GET /api/v1/subscriptions/invoices
 */
export async function getInvoices(): Promise<SubscriptionInvoice[]> {
  const { data } = await api.get<SubscriptionInvoicesResponse>(
    API_ENDPOINTS.SUBSCRIPTION_INVOICES
  );
  return data.data ?? [];
}

/**
 * Fetch full detail for one invoice (seller, billed-to, line items, totals).
 * GET /api/v1/subscriptions/invoices/:transactionId
 */
export async function getInvoiceDetail(transactionId: number): Promise<SubscriptionInvoiceDetail | null> {
  const { data } = await api.get<SubscriptionInvoiceDetailResponse>(
    API_ENDPOINTS.SUBSCRIPTION_INVOICE_DETAIL(transactionId)
  );
  return data.data ?? null;
}

/**
 * Download one invoice as a PDF. The backend streams an `application/pdf`
 * attachment generated on-demand (nothing is pre-stored). Same
 * fetch-as-Blob-then-object-URL pattern as `exportDealRoom`.
 * GET /api/v1/subscriptions/invoices/:transactionId/pdf
 */
export async function downloadInvoicePdf(transactionId: number, invoiceNumber: string): Promise<void> {
  const res = await api.get(API_ENDPOINTS.SUBSCRIPTION_INVOICE_PDF(transactionId), { responseType: "blob" });
  const blob = res.data as Blob;

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${invoiceNumber}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Stop auto-renewal at the end of the current billing period.
 * POST /api/v1/subscriptions/cancel
 *
 * Access continues until end_date; no prorated refund (locked Interpretation A).
 */
export async function cancelSubscription(): Promise<CancelSubscriptionResponse> {
  const { data } = await api.post<CancelSubscriptionResponse>(
    API_ENDPOINTS.SUBSCRIPTION_CANCEL
  );
  return data;
}

/**
 * "Keep my membership" — undo a pending cancellation while the current
 * period is still active.
 * POST /api/v1/subscriptions/reactivate
 */
export async function reactivateSubscription(): Promise<ReactivateSubscriptionResponse> {
  const { data } = await api.post<ReactivateSubscriptionResponse>(
    API_ENDPOINTS.SUBSCRIPTION_REACTIVATE
  );
  return data;
}

/**
 * Fetch the authenticated user's referral ("Vouch for someone") data.
 * GET /api/v1/subscriptions/referral
 */
export async function getReferralOverview(): Promise<ReferralOverviewData | null> {
  const { data } = await api.get<ReferralOverviewResponse>(
    API_ENDPOINTS.SUBSCRIPTION_REFERRAL
  );
  return data.data ?? null;
}

/**
 * Logs a paywall-modal impression (FRD §3.5.2/S39 — "is logged for admin
 * reporting"). Fire-and-forget from the caller; failures here should never
 * block the modal from showing.
 */
export async function logPaywallPrompt(action: string): Promise<void> {
  await api.post(API_ENDPOINTS.SUBSCRIPTION_PAYWALL_PROMPT, { action });
}
