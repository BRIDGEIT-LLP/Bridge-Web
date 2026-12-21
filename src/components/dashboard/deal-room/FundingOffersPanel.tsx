"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { AsyncState } from "@/components/ui/AsyncState";
import { useAuth } from "@/components/auth/AuthProvider";
import { fetchAllFundingOfferThreads, fetchFundingOfferDraft } from "@/services/deal-room.service";
import { getCurrentUserId } from "@/lib/jwt";
import { agoLabel } from "@/lib/connections";
import { formatMoney } from "./deal-room-meta";
import type { ApiError } from "@/lib/axios";
import type { DealFundingOffer, FundingOfferStatus } from "./types";

const CARD = "rounded-[14px] border border-[#E3E8EE] bg-white p-5";

/** Tinted pill per status (prototype: "Rejected" reads red-on-pink). */
const STATUS_PILL: Record<FundingOfferStatus, string> = {
  Draft: "bg-[#F1F3F6] text-[#5B6472]",
  Pending: "bg-[#EAF1FC] text-primary",
  Accepted: "bg-[#E6F4EA] text-[#15803d]",
  Rejected: "bg-[#FCEDEC] text-[#B3261E]",
  Countered: "bg-[#F1F3F6] text-[#5B6472]",
};

const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

/** Implied valuation from the cheque and the stake it buys. Post-money = amount ÷ equity;
 *  pre-money = post-money − amount. The offer stores only which kind it is, not a figure. */
function valuationOf(offer: DealFundingOffer): number {
  const post = offer.amount / (offer.equityPercent / 100);
  return offer.valuationType === "Post-money" ? post : post - offer.amount;
}

const valuationLabel = (offer: DealFundingOffer) => offer.valuationType.toLowerCase();

/** One negotiation thread, oldest offer first. */
interface Thread {
  rootId: string;
  offers: DealFundingOffer[];
}

/** Group the flat (oldest-first) list by thread. A root offer's root id is its own id. */
function groupByThread(offers: DealFundingOffer[]): Thread[] {
  const groups = new Map<string, DealFundingOffer[]>();
  for (const offer of offers) {
    const key = offer.rootOfferId ?? offer.id;
    groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  return Array.from(groups, ([rootId, list]) => ({ rootId, offers: list }));
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-[#5B6472]">{label}</p>
      <p className="mt-1 truncate text-[15px] font-bold text-[#1A1F2B]">{value}</p>
    </div>
  );
}

interface FundingOffersPanelProps {
  dealRoomId: string;
  /** Counterparty display name / company — used in "Your offer to …". */
  counterpartyName: string;
  counterpartyCompany: string;
  closed: boolean;
  /** True once the deal is past Negotiation — offers are view-only (server-enforced too). */
  locked: boolean;
  /** Bumped by offer socket events so the list refetches live. */
  refreshKey?: number;
  /** Open the "new offer" form. */
  /** Open the form; `draft` is the saved draft to continue editing, if any. */
  onMakeOffer: (draft?: DealFundingOffer | null) => void;
  /** Send the saved draft as-is (promotes the draft row to Pending). */
  onSendDraft: (draft: DealFundingOffer) => void;
  onAccept: (offerId: string) => void;
  onReject: (offerId: string) => void;
  /** Hand the offer up so the counter-offer form opens prefilled. */
  onCounter: (offer: DealFundingOffer) => void;
}

/**
 * Offers tab for Startup ↔ Investor rooms (prototype): an "Offers" header with
 * "+ Make an offer", then one card per negotiation thread — the latest terms (investment,
 * equity, valuation, valid until), conditions, the note, and the round-by-round history.
 * The recipient of a pending offer gets Accept / Counter / Reject on its card.
 */
export function FundingOffersPanel({
  dealRoomId,
  counterpartyName,
  counterpartyCompany,
  closed,
  locked,
  refreshKey,
  onMakeOffer,
  onSendDraft,
  onAccept,
  onReject,
  onCounter,
}: FundingOffersPanelProps) {
  const { role } = useAuth();
  const me = getCurrentUserId();
  const [offers, setOffers] = useState<DealFundingOffer[]>([]);
  /** The investor's own unsent draft, if they saved one. */
  const [draft, setDraft] = useState<DealFundingOffer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchAllFundingOfferThreads(dealRoomId)
      // Drafts are private working copies, not part of the negotiation record.
      .then((rows) => setOffers(rows.filter((o) => o.status !== "Draft")))
      .catch((err) => setError((err as ApiError).message ?? "Couldn't load the offers."))
      .finally(() => setLoading(false));
    // Only investors can draft, and only while offers are open.
    if (role === "investor" && !locked && !closed) {
      fetchFundingOfferDraft(dealRoomId)
        .then(setDraft)
        .catch(() => setDraft(null));
    } else {
      setDraft(null);
    }
  }, [dealRoomId, role, locked, closed]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state lives in load()
    load();
    // refreshKey: an offer socket event bumps it so an open tab stays live.
  }, [load, refreshKey]);

  // Newest thread first; each thread's own list stays oldest → newest.
  const threads = useMemo(() => groupByThread(offers).reverse(), [offers]);
  const hasPending = offers.some((o) => o.status === "Pending");
  // An accepted offer settles the terms: no new offers in this room (server-enforced too).
  const hasAccepted = offers.some((o) => o.status === "Accepted");
  const firstName = counterpartyName.split(" ")[0] || counterpartyName;
  const company = counterpartyCompany || counterpartyName;
  const nameOf = (o: DealFundingOffer) => (o.createdByUserId === me ? "you" : o.offeredByName.split(" ")[0] || firstName);

  // Why the button is off — said out loud instead of silently disabling it.
  const blocker = closed
    ? "This deal room is closed — no further action can be taken."
    : locked
      ? "Offers are locked — they can only be made during Negotiation."
      : hasAccepted
        ? "An offer has been accepted — no new offers can be made."
        : role === "startup"
        ? "Only investors can start an offer."
        : hasPending
          ? "Resolve the pending offer first — accept, reject or counter it."
          : null;

  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-headline text-[15px] font-bold tracking-[-0.01em] text-[#1A1F2B]">Offers</h3>
          <p className="mt-1 text-[13px] text-[#5B6472]">
            Structured terms, with every round of counter-offers kept on record. Bridge charges membership only.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onMakeOffer(draft)}
          disabled={loading || blocker !== null}
          title={blocker ?? undefined}
          className="inline-flex min-h-8 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0A49B0] disabled:cursor-not-allowed disabled:bg-[#A8BFE8]"
        >
          <Icon name="add" size={16} />
          Make an offer
        </button>
      </div>

      {blocker && (
        <p className="mt-3 flex items-center gap-2 text-xs text-[#5B6472]">
          <Icon name="lock" size={14} className="shrink-0" />
          {blocker}
        </p>
      )}

      <div className="mt-4">
        <AsyncState
          loading={loading}
          error={error}
          isEmpty={threads.length === 0 && !draft}
          emptyIcon="request_quote"
          emptyText={role === "startup" ? "No offers yet. Offers from the investor will appear here." : "No offers yet. Make an offer to start the negotiation."}
          onRetry={() => {
            setLoading(true);
            load();
          }}
        >
          <div className="flex flex-col gap-4">
            {draft && (
              <article className="rounded-xl border border-[#E3E8EE] p-4">
                <div className="flex items-start justify-between gap-3">
                  <h4 className="text-[15px] font-bold text-[#1A1F2B]">Your offer to {company}</h4>
                  <span className={`inline-flex shrink-0 items-center rounded-full border border-[#CFD6DF] px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_PILL.Draft}`}>
                    Draft
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Stat label="Investment" value={formatMoney(draft.amount, draft.currency)} />
                  <Stat label="Equity" value={`${draft.equityPercent}%`} />
                  <Stat label={`Valuation (${valuationLabel(draft)})`} value={formatMoney(valuationOf(draft), draft.currency, 0)} />
                  <Stat label="Valid until" value={fmtDate(draft.validUntil)} />
                </div>
                {draft.terms && (
                  <p className="mt-3 text-[13px] text-[#1A1F2B]">
                    <span className="font-bold">Conditions:</span> {draft.terms}
                  </p>
                )}
                {draft.notes && <p className="mt-3 text-[13px] text-[#5B6472]">“{draft.notes}”</p>}
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                  <span className="mr-auto text-xs text-[#5B6472]">Not sent yet · saved {agoLabel(draft.createdAt)}</span>
                  <button
                    type="button"
                    onClick={() => onMakeOffer(draft)}
                    disabled={loading || blocker !== null}
                    title={blocker ?? undefined}
                    className="inline-flex min-h-8 items-center justify-center rounded-lg border border-[#CFD6DF] bg-white px-3 text-[12.5px] font-semibold text-primary transition-colors hover:border-primary hover:bg-[#EAF1FC] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Edit draft
                  </button>
                  <button
                    type="button"
                    onClick={() => onSendDraft(draft)}
                    disabled={loading || blocker !== null}
                    title={blocker ?? undefined}
                    className="inline-flex min-h-8 items-center justify-center rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0A49B0] disabled:cursor-not-allowed disabled:bg-[#A8BFE8]"
                  >
                    Send offer
                  </button>
                </div>
              </article>
            )}
            {threads.map((thread) => {
              const first = thread.offers[0];
              const latest = thread.offers[thread.offers.length - 1];
              const mineRoot = first.createdByUserId === me;
              const canRespond =
                latest.status === "Pending" && latest.recipientUserId === me && !closed && !locked;

              return (
                <article key={thread.rootId} className="rounded-xl border border-[#E3E8EE] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="text-[15px] font-bold text-[#1A1F2B]">
                      {mineRoot ? `Your offer to ${company}` : `Offer from ${company}`}
                    </h4>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_PILL[latest.status]}`}
                    >
                      {latest.status}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <Stat label="Investment" value={formatMoney(latest.amount, latest.currency)} />
                    <Stat label="Equity" value={`${latest.equityPercent}%`} />
                    <Stat
                      label={`Valuation (${valuationLabel(latest)})`}
                      value={formatMoney(valuationOf(latest), latest.currency, 0)}
                    />
                    <Stat label="Valid until" value={fmtDate(latest.validUntil)} />
                  </div>

                  {latest.terms && (
                    <p className="mt-3 text-[13px] text-[#1A1F2B]">
                      <span className="font-bold">Conditions:</span> {latest.terms}
                    </p>
                  )}
                  {latest.notes && <p className="mt-3 text-[13px] text-[#5B6472]">“{latest.notes}”</p>}

                  {thread.offers.length > 1 && (
                    <div className="mt-3 border-l-2 border-[#E3E8EE] pl-3">
                      <p className="text-[13px] font-bold text-[#1A1F2B]">History</p>
                      <ul className="mt-1.5 space-y-1 text-xs text-[#5B6472]">
                        {thread.offers.map((o) => (
                          <li key={o.id}>
                            {o.isCounterOffer ? "Counter" : "Offer"} by {nameOf(o)} ·{" "}
                            {formatMoney(o.amount, o.currency)} for {o.equityPercent}% at{" "}
                            {formatMoney(valuationOf(o), o.currency, 0)} {valuationLabel(o)} · {fmtDate(o.sentAt ?? o.createdAt)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {canRespond ? (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onAccept(latest.id)}
                        className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0A49B0]"
                      >
                        <Icon name="check" size={15} />
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => onCounter(latest)}
                        className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-[#CFD6DF] bg-white px-3 text-[12.5px] font-semibold text-primary transition-colors hover:border-primary hover:bg-[#EAF1FC]"
                      >
                        <Icon name="swap_horiz" size={15} />
                        Counter
                      </button>
                      <button
                        type="button"
                        onClick={() => onReject(latest.id)}
                        className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-transparent px-3 text-[12.5px] font-semibold text-[#5B6472] transition-colors hover:bg-[#FCEDEC] hover:text-[#B3261E]"
                      >
                        <Icon name="close" size={15} />
                        Reject
                      </button>
                    </div>
                  ) : (
                    latest.status === "Pending" && (
                      <p className="mt-4 flex items-center gap-2 text-xs text-[#5B6472]">
                        <Icon name="hourglass_empty" size={14} className="shrink-0" />
                        {latest.createdByUserId === me ? `Waiting for ${firstName} to respond.` : "Waiting for a response."}
                      </p>
                    )
                  )}
                </article>
              );
            })}
          </div>
        </AsyncState>
      </div>
    </section>
  );
}
