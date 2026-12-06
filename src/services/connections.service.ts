import { api } from "@/lib/axios";
import { API_ENDPOINTS } from "@/config/constant";
import { normalizeRole } from "@/lib/roles";
import { CONNECTION_STATUS_API_VALUE } from "@/lib/connections";
import type {
  ConnectionActionPayload,
  ConnectionActionResponse,
  ConnectionDirection,
  ConnectionRequest,
  ConnectionStatus,
  SendConnectionRequestPayload,
  SendConnectionRequestResponse,
} from "@/types/api.types";

/**
 * Send a connection request (proposal) to a matched profile.
 *
 * POSTs to `/api/v1/connections`; the access token is attached automatically by
 * the axios interceptor, and the backend derives the sender + subscription tier
 * from the JWT (the sender identity in the body is for display/record only).
 */
export async function sendConnectionRequest(
  payload: SendConnectionRequestPayload,
): Promise<SendConnectionRequestResponse> {
  const { data } = await api.post<SendConnectionRequestResponse>(
    API_ENDPOINTS.CONNECTION_CREATE,
    payload,
  );
  return data;
}

/** Raw connection row as returned by GET /connections/{direction}. */
export interface RawConnection {
  connection_id?: number | string;
  deal_room_id?: string | null;
  connection_message?: string;
  product_service_details?: string;
  match_reason?: string | null;
  match_percentage?: number | null;
  decline_reason?: string | null;
  connection_status?: string;
  connection_requested_at?: string;
  connection_updated_at?: string;
  bussiness_intent?: string | string[];
  // The counterparty is the recipient (for "sent") or the requester (for "received").
  requester_first_name?: string;
  requester_last_name?: string;
  requester_role_code?: string;
  requester_company_name?: string;
  requester_profile_photo?: string | null;
  requester_city?: string | null;
  requester_funds_raised?: string | null;
  requester_user_id?: string;
  requester_role_id?: number;
  requester_company_id?: string;
  requester_is_kyc_verified?: boolean | null;
  recipient_first_name?: string;
  recipient_last_name?: string;
  recipient_role_code?: string;
  recipient_company_name?: string;
  recipient_profile_photo?: string | null;
  recipient_city?: string | null;
  recipient_funds_raised?: string | null;
  recipient_user_id?: string;
  recipient_role_id?: number;
  recipient_company_id?: string;
  recipient_is_kyc_verified?: boolean | null;
}

/** Normalize one raw backend row into the UI's ConnectionRequest. Exported for the
 *  Home screen's "Requests for you" widget, which gets its rows pre-fetched inline
 *  on the dashboard/home response rather than calling `fetchConnections` itself. */
export function toConnectionRequest(raw: RawConnection, direction: ConnectionDirection): ConnectionRequest {
  // Show the OTHER party: recipient for sent, requester for received.
  const other =
    direction === "sent"
      ? {
          first: raw.recipient_first_name,
          last: raw.recipient_last_name,
          role: raw.recipient_role_code,
          company: raw.recipient_company_name,
          photoKey: raw.recipient_profile_photo,
          city: raw.recipient_city,
          fundsRaised: raw.recipient_funds_raised,
          userId: raw.recipient_user_id,
          roleId: raw.recipient_role_id,
          companyId: raw.recipient_company_id,
          verified: raw.recipient_is_kyc_verified,
        }
      : {
          first: raw.requester_first_name,
          last: raw.requester_last_name,
          role: raw.requester_role_code,
          company: raw.requester_company_name,
          photoKey: raw.requester_profile_photo,
          city: raw.requester_city,
          fundsRaised: raw.requester_funds_raised,
          userId: raw.requester_user_id,
          roleId: raw.requester_role_id,
          companyId: raw.requester_company_id,
          verified: raw.requester_is_kyc_verified,
        };
  const name = [other.first, other.last].filter(Boolean).join(" ").trim();
  const intent = Array.isArray(raw.bussiness_intent)
    ? raw.bussiness_intent.join(", ")
    : raw.bussiness_intent ?? "";

  return {
    id: String(raw.connection_id ?? ""),
    dealRoomId: raw.deal_room_id ?? null,
    direction,
    userId: other.userId,
    roleId: other.roleId,
    companyId: other.companyId,
    name: name || other.company || "—",
    company: other.company ?? "",
    role: normalizeRole(other.role) ?? "startup",
    photoKey: other.photoKey,
    city: other.city ?? "",
    fundsRaised: other.fundsRaised ?? "",
    isVerified: other.verified === true,
    intent,
    message: raw.connection_message ?? "",
    productServiceDetails: raw.product_service_details ?? "",
    matchRationale: raw.match_reason ?? "",
    matchPercentage: raw.match_percentage ?? null,
    declineReason: raw.decline_reason ?? "",
    status: ((raw.connection_status ?? "PENDING").toUpperCase() as ConnectionStatus),
    createdAt: raw.connection_requested_at ?? "",
    updatedAt: raw.connection_updated_at ?? raw.connection_requested_at ?? "",
  };
}

/**
 * List my connection requests for a direction ("incoming" = received, "sent" = sent). GET.
 * Maps the backend's snake_case rows into the UI's ConnectionRequest shape.
 */
export async function fetchConnections(direction: ConnectionDirection): Promise<ConnectionRequest[]> {
  const { data } = await api.get<{ data?: RawConnection[] }>(API_ENDPOINTS.CONNECTIONS_LIST(direction));
  return (data.data ?? []).map((raw) => toConnectionRequest(raw, direction));
}

/** Change a request's status (accept / decline / defer / withdraw). PUT
 *  /connections/change-status, body: { connectionId, status } (title-case status). */
export async function actOnConnection(
  id: string,
  status: ConnectionStatus,
  reason?: string,
): Promise<ConnectionActionResponse> {
  const body: ConnectionActionPayload = {
    connectionId: Number(id),
    status: CONNECTION_STATUS_API_VALUE[status],
    ...(reason ? { reason } : {}),
  };
  const { data } = await api.put<ConnectionActionResponse>(API_ENDPOINTS.CONNECTION_ACTION, body);
  return data;
}

/** Requests used/limit/remaining in the current billing window (Membership screen). GET. */
export interface ConnectionUsage {
  requestsUsed: number;
  requestsLimit: number;
  requestsRemaining: number;
}

export async function fetchConnectionUsage(): Promise<ConnectionUsage | null> {
  const { data } = await api.get<{
    data?: { requests_used?: number; requests_limit?: number; requests_remaining?: number };
  }>(API_ENDPOINTS.CONNECTION_USAGE);
  // Checks requests_limit specifically, not just whether `data.data` exists —
  // a present-but-empty object (`data: {}`) would otherwise still slip past a
  // bare `!data.data` check and fall through to the `?? 0` defaults below,
  // which is exactly the misleading "0 / 0" this guard exists to avoid.
  // requests_limit is the one field that's never legitimately absent from a
  // real response (every user has *some* limit, even if it's 0), so its
  // absence is the reliable signal that this wasn't a real payload.
  if (typeof data.data?.requests_limit !== "number") return null;
  return {
    requestsUsed: data.data.requests_used ?? 0,
    requestsLimit: data.data.requests_limit ?? 0,
    requestsRemaining: data.data.requests_remaining ?? 0,
  };
}
