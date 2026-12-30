"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { AsyncState } from "@/components/ui/AsyncState";
import { agoLabel } from "@/lib/connections";
import { formatDateTime } from "@/lib/utils";
import { fetchDealRoomActivity } from "@/services/deal-room.service";
import { DEAL_STAGES, stageIndexFromValue } from "./deal-room-meta";
import type { DealActivityEvent } from "./types";

interface ActivityTabProps {
  dealRoomId: string;
  counterpartyName: string;
  /** Changes whenever something in the room happened (socket events, stage change), so
   *  an open Activity tab refetches live instead of going stale. */
  refreshKey: number;
}

export const ACTIVITY_ICONS: Record<DealActivityEvent["type"], string> = {
  ROOM_CREATED: "handshake",
  STAGE_REQUESTED: "flag",
  STAGE_ACCEPTED: "flag_circle",
  STAGE_REJECTED: "flag",
  OFFER_SENT: "request_quote",
  OFFER_COUNTERED: "swap_horiz",
  OFFER_ACCEPTED: "task_alt",
  OFFER_REJECTED: "cancel",
  TERM_SHEET_UPDATED: "description",
  MEETING_SCHEDULED: "event",
  FILE_SHARED: "attach_file",
  ROOM_CLOSED: "lock",
};

/** Unabbreviated amount with digit grouping — Indian grouping for INR. */
function formatFullAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

/** Offer events arrive as "INR 50000000.00 · 5.00%" — shown here with the full amount: "₹5,00,00,000 · 5%" (cards and lists use "₹5 Cr"). */
function offerDetail(detail: string): string {
  const m = /^([A-Z]{3}) ([\d.]+) · ([\d.]+)%$/.exec(detail);
  return m ? `${formatFullAmount(Number(m[2]), m[1])} · ${Number(m[3])}%` : detail;
}

/** One human sentence per event. `who` is "You" or the actor's first name. */
export function activitySentence(e: DealActivityEvent, who: string, counterpartyName: string): string {
  const stage = DEAL_STAGES[stageIndexFromValue(e.detail)] ?? e.detail;
  switch (e.type) {
    case "ROOM_CREATED":
      return `Introduction accepted. This room is private to you and ${counterpartyName}.`;
    case "STAGE_REQUESTED":
      return `${who} asked to move to ${stage}`;
    case "STAGE_ACCEPTED":
      return `${who} accepted — the deal moved to ${stage}`;
    case "STAGE_REJECTED":
      return `${who} declined the move to ${stage}`;
    case "OFFER_SENT":
      return `${who} sent a funding offer (${offerDetail(e.detail)})`;
    case "OFFER_COUNTERED":
      return `${who} sent a counter-offer (${offerDetail(e.detail)})`;
    case "OFFER_ACCEPTED":
      return `${who} accepted the offer (${offerDetail(e.detail)})`;
    case "OFFER_REJECTED":
      return `${who} rejected the offer (${offerDetail(e.detail)})`;
    case "TERM_SHEET_UPDATED":
      return `${who} updated the term sheet (${e.detail})`;
    case "MEETING_SCHEDULED":
      return `${who} scheduled a meeting: ${e.detail}`;
    case "FILE_SHARED":
      return `${who} shared ${e.detail}`;
    case "ROOM_CLOSED":
      return `${who} closed the deal room${e.detail ? ` — ${e.detail}` : ""}`;
  }
}

/** Activity tab: a newest-first timeline of stage changes, offers, term sheets, meetings,
 *  files and the room opening/closing (`GET /deal-rooms/:id/activity`). */
export function ActivityTab({ dealRoomId, counterpartyName, refreshKey }: ActivityTabProps) {
  const [events, setEvents] = useState<DealActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchDealRoomActivity(dealRoomId)
      .then(setEvents)
      .catch(() => setError("Couldn't load the activity. Please try again."))
      .finally(() => setLoading(false));
  }, [dealRoomId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state lives in load()
    load();
    // refreshKey deliberately included: socket events bump it so the open tab stays live.
  }, [load, refreshKey]);

  const firstName = counterpartyName.split(" ")[0] || counterpartyName;

  return (
    <div className="rounded-[14px] border border-[#E3E8EE] bg-white p-5">
      <AsyncState
        loading={loading}
        error={error}
        isEmpty={events.length === 0}
        emptyIcon="history"
        emptyText="No activity yet."
        onRetry={() => {
          setLoading(true);
          load();
        }}
      >
        <ol className="flex flex-col">
          {events.map((e, i) => (
            <li key={`${e.type}-${e.at}-${i}`} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#EAF1FC] text-primary">
                  <Icon name={ACTIVITY_ICONS[e.type]} size={15} />
                </span>
                {i < events.length - 1 && <span aria-hidden className="my-1 w-px flex-1 bg-[#E3E8EE]" />}
              </div>
              <div className="min-w-0 flex-1 pb-5">
                <p className="pt-1 text-[13px] text-[#1A1F2B]">
                  {activitySentence(e, e.byMe ? "You" : e.actorName || firstName, firstName)}
                </p>
                <p className="mt-0.5 text-xs text-[#5B6472]" title={formatDateTime(e.at)}>
                  {agoLabel(e.at)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </AsyncState>
    </div>
  );
}
