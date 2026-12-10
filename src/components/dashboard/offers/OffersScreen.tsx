"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { AsyncState } from "@/components/ui/AsyncState";
import { getCurrentUserId } from "@/lib/jwt";
import { formatMoney } from "@/components/dashboard/deal-room/deal-room-meta";
import type { DealFundingOffer, DealRoom, FundingOfferStatus } from "@/components/dashboard/deal-room/types";

/** One offer thread (its latest version) plus the deal room it lives in. */
export interface RoomOffer {
  offer: DealFundingOffer;
  room: DealRoom;
}

const STATUS_PILL: Record<FundingOfferStatus, string> = {
  Draft: "border-[#E3E8EE] bg-[#F1F3F6] text-[#5B6472]",
  Pending: "border-[#CFDDF7] bg-[#EAF1FC] text-primary",
  Accepted: "border-[#CDE8D5] bg-[#E6F4EA] text-[#15803d]",
  Rejected: "border-[#F0C9C6] bg-[#FCEDEC] text-[#B3261E]",
  Countered: "border-[#E3E8EE] bg-[#F1F3F6] text-[#5B6472]",
};

const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

const valuationOf = (o: DealFundingOffer) => {
  const post = o.amount / (o.equityPercent / 100);
  return o.valuationType === "Post-money" ? post : post - o.amount;
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-[#5B6472]">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-[#1A1F2B]">{value}</p>
    </div>
  );
}

interface OffersScreenProps {
  offers: RoomOffer[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

/**
 * Offers screen (prototype): "Funding offers from investors you're connected with", a card
 * per offer thread with investment / equity / valuation / valid-until, conditions and note.
 * Offers awaiting the user's reply sort first and carry a "Needs your reply" pill. Accept /
 * Counter / Reject happen inside the deal room (they run over its socket), so those buttons
 * open the room.
 */
export function OffersScreen({ offers, loading, error, onRetry }: OffersScreenProps) {
  const router = useRouter();
  const me = getCurrentUserId();

  const needsReply = (o: DealFundingOffer) => o.status === "Pending" && o.recipientUserId === me;

  const sorted = useMemo(
    () =>
      [...offers].sort(
        (a, b) =>
          Number(needsReply(b.offer)) - Number(needsReply(a.offer)) ||
          new Date(b.offer.sentAt ?? b.offer.createdAt).getTime() - new Date(a.offer.sentAt ?? a.offer.createdAt).getTime(),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- needsReply only closes over `me`
    [offers, me],
  );

  return (
    <div className="flex w-full max-w-[1180px] flex-col px-4 pb-10 pt-4 sm:px-8 sm:pt-5">
      <div className="w-full max-w-[892px]">
      <h1 className="font-headline text-[19px] font-bold tracking-[-0.01em] text-[#1A1F2B]">Offers</h1>
      <p className="mt-5 text-xs text-[#5B6472]">Funding offers from investors you&apos;re connected with.</p>

      <div className="mt-5">
        <AsyncState
          loading={!!loading}
          error={error ?? null}
          isEmpty={sorted.length === 0}
          emptyIcon="request_quote"
          emptyText="No offers yet. Offers made in your deal rooms will appear here."
          onRetry={onRetry}
        >
          <div className="flex flex-col gap-4">
            {sorted.map(({ offer, room }) => {
              const mine = offer.createdByUserId === me;
              const reply = needsReply(offer);
              const who = room.counterparty.name;
              const company = room.counterparty.company;
              const openRoom = () => router.push(`/dashboard/deal-room/${room.id}?tab=offers`);

              return (
                <section key={`${room.id}-${offer.rootOfferId ?? offer.id}`} className="rounded-2xl border border-[#E3E8EE] bg-white p-[11px] pb-4">
                  <article className="rounded-xl border border-[#E3E8EE] bg-white px-3.5 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-[13px] font-bold text-[#1A1F2B]">
                        {mine ? "Your offer to" : "Offer from"} {who}
                        {company ? `, ${company}` : ""}
                      </h2>
                      {reply ? (
                        <span className="inline-flex shrink-0 items-center rounded-full bg-[#FFF4D6] px-2 py-0.5 text-[10px] font-semibold text-[#8A5A00]">
                          Needs your reply
                        </span>
                      ) : (
                        <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_PILL[offer.status]}`}>
                          {offer.status}
                        </span>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
                      <Stat label="Investment" value={formatMoney(offer.amount, offer.currency)} />
                      <Stat label="Equity" value={`${offer.equityPercent}%`} />
                      <Stat label={`Valuation (${offer.valuationType.toLowerCase()})`} value={formatMoney(valuationOf(offer), offer.currency, 0)} />
                      <Stat label="Valid until" value={fmtDate(offer.validUntil)} />
                    </div>

                    {offer.terms && (
                      <p className="mt-3 text-xs text-[#1A1F2B]">
                        <span className="font-bold">Conditions:</span> {offer.terms}
                      </p>
                    )}
                    {offer.notes && <p className="mt-3 text-xs text-[#5B6472]">“{offer.notes}”</p>}

                    {reply ? (
                      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                        <button type="button" onClick={openRoom} className="inline-flex h-7 items-center rounded-md border border-[#F0C9C6] bg-white px-2.5 text-[11px] font-semibold text-[#B3261E] transition-colors hover:bg-[#FCEDEC]">
                          Reject
                        </button>
                        <button type="button" onClick={openRoom} className="inline-flex h-7 items-center rounded-md border border-[#CFD6DF] bg-white px-2.5 text-[11px] font-semibold text-primary transition-colors hover:border-primary hover:bg-[#EAF1FC]">
                          Counter
                        </button>
                        <button type="button" onClick={openRoom} className="inline-flex h-7 items-center rounded-md bg-primary px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#0A49B0]">
                          Accept
                        </button>
                      </div>
                    ) : (
                      offer.status === "Pending" && (
                        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#5B6472]">
                          <Icon name="hourglass_empty" size={13} className="shrink-0" />
                          Waiting for {who.split(" ")[0] || who} to respond.
                        </p>
                      )
                    )}
                  </article>

                  <Link href={`/dashboard/deal-room/${room.id}?tab=offers`} className="mt-3 inline-block px-3.5 text-xs font-semibold text-primary hover:underline">
                    Open in deal room
                  </Link>
                </section>
              );
            })}
          </div>
        </AsyncState>
      </div>
      </div>
    </div>
  );
}
