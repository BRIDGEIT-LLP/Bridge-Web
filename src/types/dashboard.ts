// src/types/dashboard.ts

import type { ExploreMatch } from "./api.types";
import type { ConnectionRequest } from "./api.types";
import type { DealRoom } from "@/components/dashboard/deal-room/types";

export interface UserDashboardData {
  profile?: {
    firstName: string;
    lastName: string;
    organizationName: string;
    role: string;
    isActive: boolean;
    kycStatus: string;
  };
  stats?: {
    connectionsSent: number;
    connectionsReceived: number;
    connectionsAccepted: number;
    activeDealRooms: number;
    kycDocumentsCount: number;
    upcomingMeetingsCount: number;
    profileViews: number;
    watchlistCount: number;
  };
}

/** Dummy Vouch/Referral data — no backing model yet (FRD §3.7 not built). */
export interface VouchWidgetData {
  vouchCode: string;
  totalVouched: number;
  pendingInvites: number;
  freeMonthsEarned: number;
  recentVouches: { name: string; organizationName: string; status: string }[];
}

/** S10 Home screen widget set (GET /users/dashboard/home). */
export interface HomeDashboardData {
  /** Count of candidates the matching engine currently returns (capped at its own
   *  limit) — "Introductions waiting" stat card. */
  introductionsWaitingCount: number;
  topIntroductions: ExploreMatch[];
  requestsForYou: ConnectionRequest[];
  dealRooms: DealRoom[];
  monthlyRequests: {
    sent: number;
    limit: number;
    remaining: number;
  };
  /** Discovery-trial status. `hasActiveSubscription` is `null` when the backend
   *  couldn't determine it (e.g. the matching lookup failed) — treat that the same
   *  as "subscribed" for banner purposes, never as "on trial". `hasActiveSubscription
   *  === false` alone does NOT mean "on trial" — it's also false for a user with no
   *  subscription at all, so trial UI must check `status === "trial"` directly (see
   *  DiscoveryTrialBanner.tsx). `trialDaysRemaining` is populated whenever `status`
   *  is `"trial"`, null otherwise (including when the trial's end date couldn't be
   *  parsed). */
  membership: {
    hasActiveSubscription: boolean | null;
    trialDaysRemaining: number | null;
    /** Current subscription status (e.g. "grace" once a payment has failed twice, "trial" on the free trial), null if unknown or no subscription exists. */
    status: string | null;
    /** Human-readable date (dd MMM yyyy) the grace period ends, only set while status is "grace". */
    gracePeriodEndsAt: string | null;
  };
  vouch: VouchWidgetData;
}

export interface AdminDashboardData {
  adminProfile?: {
    name: string;
    role: string;
  };
  stats?: {
    totalUsers: number;
    suspendedUsers: number;
    newRegistrationsLast7Days: number;
    kycPending: number;
    kycApproved: number;
    kycRejected: number;
  };
}

export interface SuperAdminDashboardData {
  adminProfile?: {
    name: string;
    role: string;
  };
  stats?: {
    totalUsers: number;
    totalOrganizations: number;
    kycPending: number;
    activeToday: number;
    kycApproved: number;
    kycRejected: number;
    suspendedUsers: number;
    newRegistrationsLast7Days: number;
    totalAdmins: number;
    activeAdmins: number;
    suspendedAdmins: number;
  };
}
