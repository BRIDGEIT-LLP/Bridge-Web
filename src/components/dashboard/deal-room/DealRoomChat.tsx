"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Icon } from "@/components/ui/Icon";
import { useAuth } from "@/components/auth/AuthProvider";
import { MessageBubble } from "./MessageBubble";
import { DealRoomHeaderCard } from "./DealRoomHeaderCard";
import { DealSidePanel, type DealPanelSection } from "./DealSidePanel";
import { CounterpartyGlance } from "./CounterpartyGlance";
import { GoodToKnow } from "./GoodToKnow";
import { ActivityTab, ACTIVITY_ICONS, activitySentence } from "./ActivityTab";
import { CLOSE_DEAL_REASONS, NEGOTIATION_STAGE, dayLabel } from "./deal-room-meta";
import { DocumentPreviewModal } from "@/components/onboarding/DocumentPreviewModal";
import { Modal } from "@/components/modal/Modal";
import { Drawer } from "@/components/ui/Drawer";
import { Loader } from "@/components/common/loader";
import { Select } from "@/components/ui/Select";
import { exportDealRoom, archiveDealRoom, unarchiveDealRoom, fetchDealRoomActivity } from "@/services/deal-room.service";
import type { ApiError } from "@/lib/axios";
import type { DealActivityEvent, DealAttachment, DealRoom, FundingOfferFormValues, PreviewableFile, TermSheetFormValues } from "./types";

interface DealRoomChatProps {
  /** The room to render, including its message thread. The parent owns the data source
   *  (REST/socket for the live page, the in-memory store for the demo). */
  room: DealRoom;
  /** Where the back arrow navigates (live vs demo list route). */
  backHref: string;
  /** Send a message: `text` and/or an attached `file`. `downloadAllowed` marks whether the
   *  recipient may download the file (else view-only). The parent persists it (live page
   *  uploads the file / emits the text; demo appends locally). */
  onSendMessage: (text: string, file?: File, downloadAllowed?: boolean) => void;
  /** Close the deal with the chosen reason; the parent flips the room to CLOSED. May be
   *  async (live page persists it via the backend) — rejecting keeps the confirm modal open. */
  onCloseDeal: (reason: string) => void | Promise<void>;
  /** The counterparty is currently typing → show the "typing…" indicator. */
  counterpartyTyping?: boolean;
  /** Call on each composer keystroke (emits `typing`, throttled by the socket hook). */
  onTyping?: () => void;
  /** Call when the draft is sent/cleared (emits `stop_typing`). */
  onStopTyping?: () => void;
  /** Is the counterparty currently online (has this deal room open)? Drives the
   *  status-bar dot + label — sourced from the socket's `user_presence` event via the
   *  parent page. */
  counterpartyOnline?: boolean;
  /** True once the room is on the final pipeline stage — nothing further to request. */
  isLastStage: boolean;
  /** Bumped whenever a `meeting_scheduled` socket event lands, so the side panel's
   *  "Upcoming Meetings" list refetches live. Omit (demo page) to disable this. */
  meetingsRefreshKey?: number;
  /** Bumped whenever a `new_message` socket event carries a file attachment, so the
   *  side panel's Shared Files preview refetches live. Omit (demo page) to disable this. */
  filesRefreshKey?: number;
  /** Ask the counterparty to move to the next stage. */
  onRequestNextStage: () => void;
  /** Accept the counterparty's pending stage-update request. */
  onAcceptStage: () => void;
  /** Reject the counterparty's pending stage-update request. */
  onRejectStage: () => void;
  /** Bumped whenever a funding_offer_created/_responded socket event lands, so the side
   *  panel's Funding Offer card refetches live. Omit (demo page) to disable this. */
  fundingOfferRefreshKey?: number;
  /** Send a brand-new funding offer (investor only). */
  onSendFundingOffer: (values: FundingOfferFormValues, draftId?: string) => void | Promise<void>;
  /** Save the new offer as a private draft (investor only). */
  onSaveFundingOfferDraft: (values: FundingOfferFormValues, draftId?: string) => void;
  /** Accept the given pending funding offer (recipient only). */
  onAcceptFundingOffer: (offerId: string) => void;
  /** Reject the given pending funding offer (recipient only). */
  onRejectFundingOffer: (offerId: string) => void;
  /** Submit a counter against the given funding offer (recipient only). */
  onCounterFundingOffer: (offerId: string, values: FundingOfferFormValues) => void | Promise<void>;
  /** Bumped whenever a term_sheet_updated socket event lands, so the side panel's
   *  B2B Term Sheet card refetches live. Omit (demo page) to disable this. */
  termSheetRefreshKey?: number;
  /** Save an edit to the B2B term sheet (either party). */
  onSaveTermSheet: (values: TermSheetFormValues) => void | Promise<void>;
  /** Set when the current user's membership is 'grace' (payment failed, read-only lock,
   *  FRD §3.4/S40) or 'suspended' (membership ended, FRD §3.9/S41) — renders the banner,
   *  the "Read-only" badge, and swaps the composer for a locked bar. Omit/null when the
   *  membership is unrestricted. */
  membershipRestriction?: { status: "grace" | "suspended"; message: string } | null;
  /** Re-opens checkout for the current plan — wired to the banner/composer's "Update
   *  payment" (grace) or "Renew" (suspended) button. */
  onUpdatePayment?: () => void;
  /**
   * Set right after Razorpay reports a declined payment from this page's
   * "Update payment"/"Renew" button. No toast (2026-12-14 decision) — this is
   * the only feedback for a suspended "Renew" attempt, whose own banner above
   * says nothing about a failed retry. Suppressed for grace, whose banner
   * already explicitly describes a failed payment.
   */
  paymentFailedMessage?: string | null;
}


/** Activity shown inline in the conversation as system notices (the rest — files, meetings —
 *  already appear as messages or live in the side panel). */
const CONVERSATION_EVENTS: ReadonlySet<DealActivityEvent["type"]> = new Set([
  "STAGE_REQUESTED",
  "STAGE_ACCEPTED",
  "STAGE_REJECTED",
  "OFFER_SENT",
  "OFFER_COUNTERED",
  "OFFER_ACCEPTED",
  "OFFER_REJECTED",
  "TERM_SHEET_UPDATED",
]);

type DealTab = "conversation" | "documents" | "offers" | "activity";

const TABS: { key: DealTab; label: string; icon: string }[] = [
  { key: "conversation", label: "Conversation", icon: "chat_bubble" },
  { key: "documents", label: "Documents", icon: "description" },
  { key: "offers", label: "Offers", icon: "currency_rupee" },
  { key: "activity", label: "Activity", icon: "show_chart" },
];

interface PendingFile {
  name: string;
  size: number;
  kind: DealAttachment["kind"];
  url: string;
  file: File;
  /** Sender's choice: may the recipient download this file? Default false (view-only). */
  downloadAllowed: boolean;
}

/**
 * Presentational workspace for a single deal room — deal header with Close Deal, the
 * 4-stage pipeline stepper, then the chat card (status bar, dated thread, composer) and
 * the side panel. Data-source agnostic: it renders `room` and calls `onSendMessage` /
 * `onCloseDeal`, so the live page (service-backed) and demo page (store-backed) reuse it.
 */
export function DealRoomChat({
  room,
  backHref,
  onSendMessage,
  onCloseDeal,
  counterpartyTyping = false,
  onTyping,
  onStopTyping,
  counterpartyOnline = false,
  isLastStage,
  meetingsRefreshKey,
  filesRefreshKey,
  onRequestNextStage,
  onAcceptStage,
  onRejectStage,
  fundingOfferRefreshKey,
  onSendFundingOffer,
  onSaveFundingOfferDraft,
  onAcceptFundingOffer,
  onRejectFundingOffer,
  onCounterFundingOffer,
  termSheetRefreshKey,
  onSaveTermSheet,
  membershipRestriction = null,
  onUpdatePayment,
  paymentFailedMessage = null,
}: DealRoomChatProps) {
  const { role } = useAuth();
  const { counterparty: cp } = room;
  const messages = room.messages;
  const closed = room.status === "CLOSED";
  const readOnly = closed || !!membershipRestriction;
  const firstName = cp.name.split(" ")[0] || cp.name;
  const isB2B = role === "b2b_enterprise" && cp.role === "b2b_enterprise";
  // Offers (funding) for startup/investor, the term sheet for B2B — both start at Negotiation.
  const hasOffers = (role === "startup" || role === "investor" || isB2B) && room.stage >= NEGOTIATION_STAGE;
  // `?tab=offers` (from the Offers page) opens the room straight on its Offers tab.
  const requestedTab = useSearchParams().get("tab");
  const [tab, setTab] = useState<DealTab>(requestedTab === "offers" && hasOffers ? "offers" : "conversation");

  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<PendingFile | null>(null);
  // The file currently open in the watermarked preview modal (null = closed).
  const [preview, setPreview] = useState<PreviewableFile | null>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeReason, setCloseReason] = useState("");
  const [exporting, setExporting] = useState(false);
  // Per-user archive state — toggles the Archive/Unarchive button. Seeded from the room
  // and re-synced if a different room loads.
  const [archived, setArchived] = useState(!!room.isArchived);
  const [archiving, setArchiving] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- keep the toggle in sync with the loaded room
    setArchived(!!room.isArchived);
  }, [room.id, room.isArchived]);

  // Download the deal room's chats + media as a stage-organized zip
  // (GET /deal-rooms/:id/export, streamed as an attachment).
  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportDealRoom(room.id);
      toast.success("Deal room exported.");
    } catch (err) {
      toast.error((err as ApiError).message ?? "Couldn't export the deal room.");
    } finally {
      setExporting(false);
    }
  };

  // Archive / unarchive this room for the current user (per-user view). Toggles the
  // button label between "Archive" and "Unarchive".
  const handleToggleArchive = async () => {
    if (archiving) return;
    setArchiving(true);
    try {
      if (archived) {
        await unarchiveDealRoom(room.id);
        setArchived(false);
        toast.success("Deal room unarchived.");
      } else {
        await archiveDealRoom(room.id);
        setArchived(true);
        toast.success("Deal room archived. Find it under the Archived tab.");
      }
    } catch (err) {
      toast.error((err as ApiError).message ?? "Couldn't update the archive state.");
    } finally {
      setArchiving(false);
    }
  };
  const [closing, setClosing] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Bring the newest message into view. scrollIntoView on a bottom anchor works whether
  // the thread itself scrolls or (fallback) the outer dashboard container does — so a
  // just-sent message is never left below the fold.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [messages, counterpartyTyping]);

  const pickFile = (file: File) => {
    const kind: DealAttachment["kind"] = file.type.startsWith("image/") ? "image" : "file";
    // Default to view-only; the sender opts into downloads via the composer toggle.
    setPending({ name: file.name, size: file.size, kind, url: URL.createObjectURL(file), file, downloadAllowed: false });
  };

  const send = () => {
    if (readOnly) return;
    const text = draft.trim();
    if (!text && !pending) return;

    onSendMessage(text, pending?.file, pending?.downloadAllowed);
    setDraft("");
    setPending(null);
    onStopTyping?.();
  };

  // Open the watermarked preview modal for a shared file. Needs a server-side s3Key —
  // just-picked / demo attachments (no upload yet) have none, so they're skipped.
  const openPreview = (file: PreviewableFile) => {
    if (!file.s3Key) {
      toast.error("This file isn't available to preview.");
      return;
    }
    setPreview(file);
  };

  const handleClose = () => {
    if (closed) return;
    setCloseModalOpen(true);
  };

  const dismissCloseModal = () => {
    setCloseModalOpen(false);
    setCloseReason("");
  };

  const handleConfirmClose = async () => {
    if (closing || !closeReason) return;
    setClosing(true);
    try {
      await onCloseDeal(closeReason);
      dismissCloseModal();
    } catch {
      // Error toast is the caller's responsibility; keep the modal open to retry/cancel.
    } finally {
      setClosing(false);
    }
  };

  // One place to render the stateful panel cards, so every tab passes the same wiring.
  const renderPanel = (sections: DealPanelSection[]) => (
    <DealSidePanel
      room={room}
      closed={closed}
      sections={sections}
      meetingsRefreshKey={meetingsRefreshKey}
      filesRefreshKey={filesRefreshKey}
      onPreview={openPreview}
      fundingOfferRefreshKey={fundingOfferRefreshKey}
      onSendFundingOffer={onSendFundingOffer}
      onSaveFundingOfferDraft={onSaveFundingOfferDraft}
      onAcceptFundingOffer={onAcceptFundingOffer}
      onRejectFundingOffer={onRejectFundingOffer}
      onCounterFundingOffer={onCounterFundingOffer}
      termSheetRefreshKey={termSheetRefreshKey}
      onSaveTermSheet={onSaveTermSheet}
    />
  );

  // Right column of the Conversation tab (and the mobile "Deal details" drawer).
  const aside = (
    <div className="flex flex-col gap-4">
      <CounterpartyGlance counterparty={cp} />
      {renderPanel(["meetings"])}
      <GoodToKnow exporting={exporting} onExport={handleExport} />
    </div>
  );

  // Anything that happened in the room bumps this, so an open Activity tab refetches live.
  const activityRefreshKey =
    (meetingsRefreshKey ?? 0) +
    (filesRefreshKey ?? 0) +
    (fundingOfferRefreshKey ?? 0) +
    (termSheetRefreshKey ?? 0) +
    room.stage +
    (room.pendingStageRequest ? 1 : 0) +
    (closed ? 1 : 0);

  // Stage-change and offer activity, fetched from the same timeline as the Activity tab and
  // refetched whenever something in the room changes. Failures are silent (chat still works).
  const [roomEvents, setRoomEvents] = useState<DealActivityEvent[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetchDealRoomActivity(room.id)
      .then((events) => {
        if (!cancelled) setRoomEvents(events.filter((e) => CONVERSATION_EVENTS.has(e.type)));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [room.id, activityRefreshKey]);

  // Messages and activity notices on one chronological thread (messages first on a tie).
  const thread = useMemo(() => {
    const items: ({ kind: "msg"; at: string; m: (typeof messages)[number] } | { kind: "event"; at: string; e: DealActivityEvent })[] = [
      ...messages.map((m) => ({ kind: "msg" as const, at: m.at, m })),
      ...roomEvents.map((e) => ({ kind: "event" as const, at: e.at, e })),
    ];
    return items
      .map((item, index) => ({ item, index }))
      .sort((a, b) => Date.parse(a.item.at) - Date.parse(b.item.at) || a.index - b.index)
      .map(({ item }) => item);
  }, [messages, roomEvents]);

  const pillClass =
    "rounded-full border border-[#E3E8EE] bg-white px-2.5 py-0.5 text-[11px] text-[#5B6472]";
  const createdDay = room.createdAt ? dayLabel(room.createdAt) : null;

  return (
    // h-full (not 100vh) fills the dashboard layout's own scroll container exactly, so
    // ONLY the message thread (or the active tab's content) scrolls — the page title,
    // header card and tab bar stay pinned. min-h-0 lets flex children shrink.
    <div className="mx-auto flex h-full min-h-0 max-w-6xl flex-col gap-3 p-3 sm:p-4 md:gap-4 md:p-6">
      {/* Membership read-only banner (S40 grace / S41 suspended) */}
      {membershipRestriction && (
        <div
          className={`flex shrink-0 flex-col gap-3 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
            membershipRestriction.status === "grace"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          <span className="flex items-start gap-3">
            <Icon name="warning" size={18} className="mt-0.5 shrink-0" />
            <span>{membershipRestriction.message}</span>
          </span>
          {onUpdatePayment && (
            <button
              type="button"
              onClick={onUpdatePayment}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-primary px-4 text-sm font-bold text-on-primary shadow-sm transition-opacity hover:opacity-90"
            >
              {membershipRestriction.status === "grace" ? "Update payment" : "Renew"}
            </button>
          )}
        </div>
      )}

      {paymentFailedMessage && membershipRestriction?.status !== "grace" && (
        <div className="flex shrink-0 items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <Icon name="error" size={18} className="mt-0.5 shrink-0" />
          <span>
            <span className="font-semibold">Payment failed.</span> {paymentFailedMessage}
          </span>
        </div>
      )}

      {/* Breadcrumb + page title, with the room-level actions on the right */}
      <div className="flex shrink-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={backHref} className="text-xs font-medium text-primary hover:underline">
            Deal rooms
          </Link>
          <h1 className="font-headline text-xl font-bold tracking-[-0.01em] text-[#1A1F2B]">Deal room</h1>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleToggleArchive}
            disabled={archiving}
            aria-label={archived ? "Unarchive deal room" : "Archive deal room"}
            className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-[#CFD6DF] bg-white px-2.5 text-[12.5px] font-semibold text-[#5B6472] transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {archiving ? <Loader size="small" /> : <Icon name={archived ? "unarchive" : "archive"} size={15} />}
            <span className="hidden sm:inline">{archived ? "Unarchive" : "Archive"}</span>
          </button>

          {membershipRestriction && !closed && (
            <span className="inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-full bg-red-100 text-sm font-semibold text-red-700 sm:h-auto sm:w-auto sm:px-4 sm:py-2">
              <Icon name="lock" size={16} />
              <span className="hidden sm:inline">Read-only</span>
            </span>
          )}
          {!closed && (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close deal"
              className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-error px-2.5 text-[12.5px] font-semibold text-on-error transition-opacity hover:opacity-90"
            >
              <Icon name="close" size={15} />
              <span className="hidden sm:inline">Close deal</span>
            </button>
          )}
        </div>
      </div>

      {/* Counterparty, stage bar and the stage action */}
      <DealRoomHeaderCard
        room={room}
        closed={closed}
        isLastStage={isLastStage}
        isB2B={isB2B}
        onRequestNextStage={onRequestNextStage}
        onAcceptStage={onAcceptStage}
        onRejectStage={onRejectStage}
      />

      {/* Tabs */}
      <div role="tablist" className="flex shrink-0 gap-1 overflow-x-auto border-b border-[#E3E8EE]">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.key)}
              className={`-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-semibold transition-colors ${
                active
                  ? "border-primary text-primary"
                  : "border-transparent text-[#5B6472] hover:text-[#1A1F2B]"
              }`}
            >
              <Icon name={t.icon} size={17} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ---------------- Conversation ---------------- */}
      {tab === "conversation" && (
        <div className="flex min-h-0 flex-1 gap-4">
          {/* Chat card — flex-1 + min-h-0 so its inner thread is the scroll region. */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col rounded-[14px] border border-[#E3E8EE] bg-white">
            {/* Slim status row: presence dot + label (and the mobile details button) */}
            <div className="flex shrink-0 items-center gap-2 border-b border-[#E3E8EE] px-4 py-2">
              <span
                aria-hidden
                className={`size-2 shrink-0 rounded-full ${!closed && counterpartyOnline ? "bg-[#16a34a]" : "bg-outline-variant"}`}
              />
              <p className="min-w-0 flex-1 truncate text-xs text-[#5B6472]">
                {closed
                  ? "Chat closed"
                  : counterpartyTyping
                    ? `${firstName} is typing…`
                    : counterpartyOnline
                      ? `${firstName} is online`
                      : `${firstName} is offline`}
              </p>
              <div className="lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobilePanelOpen(true)}
                  aria-label="Show deal details"
                  title="Deal details"
                  className="inline-flex size-8 items-center justify-center rounded-lg text-[#5B6472] transition-colors hover:bg-[#F6F8FA] hover:text-[#1A1F2B]"
                >
                  <Icon name="info" size={20} />
                </button>
              </div>
            </div>

            {/* Message thread — the ONLY scroll region on this tab. */}
            <div ref={threadRef} className="thin-scrollbar min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-[#F6F8FA] px-3 py-4 sm:px-5">
              {/* Opening line: when the room started + the system notice */}
              {createdDay && (
                <div className="flex justify-center py-1">
                  <span className={pillClass}>{createdDay}</span>
                </div>
              )}
              <p className="flex items-center justify-center gap-1.5 pb-1 text-center text-xs text-[#5B6472]">
                <Icon name="lock" size={13} className="shrink-0" />
                Introduction accepted. This room is private to you and {firstName}.
              </p>

              {thread.map((item, i) => {
                const day = dayLabel(item.at);
                const prevDay = i > 0 ? dayLabel(thread[i - 1]!.at) : createdDay;
                return (
                  <Fragment key={item.kind === "msg" ? `m-${item.m.id}` : `e-${item.e.type}-${item.e.at}-${i}`}>
                    {day !== prevDay && (
                      <div className="flex justify-center py-1">
                        <span className={pillClass}>{day}</span>
                      </div>
                    )}
                    {item.kind === "msg" ? (
                      <MessageBubble message={item.m} onPreview={openPreview} />
                    ) : (
                      <p className="flex items-center justify-center gap-1.5 py-0.5 text-center text-xs text-[#5B6472]">
                        <Icon name={ACTIVITY_ICONS[item.e.type]} size={13} className="shrink-0" />
                        {activitySentence(item.e, item.e.byMe ? "You" : item.e.actorName || firstName, firstName)}
                      </p>
                    )}
                  </Fragment>
                );
              })}

              {/* Typing indicator — shown while the counterparty is composing. */}
              {counterpartyTyping && !closed && (
                <div className="flex">
                  <span className="inline-flex items-center gap-1 rounded-[10px] border border-[#E3E8EE] bg-white px-3.5 py-3">
                    <span className="size-1.5 animate-bounce rounded-full bg-[#5B6472] [animation-delay:-0.2s]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-[#5B6472] [animation-delay:-0.1s]" />
                    <span className="size-1.5 animate-bounce rounded-full bg-[#5B6472]" />
                  </span>
                </div>
              )}

              {/* Scroll anchor — the newest message is kept in view via this element. */}
              <div ref={bottomRef} />
            </div>

            {/* Composer — replaced by a notice once the room is closed or membership-restricted */}
            {closed ? (
              <div className="flex shrink-0 items-center justify-center gap-2 border-t border-[#E3E8EE] px-3 py-4 text-center text-xs text-[#5B6472] sm:px-4 sm:text-sm">
                <Icon name="lock" size={18} className="shrink-0" />
                This deal room is closed. You can no longer send or receive messages.
              </div>
            ) : membershipRestriction ? (
              <div className="flex shrink-0 flex-col items-center justify-center gap-2 border-t border-[#E3E8EE] px-3 py-4 text-center text-xs text-red-700 sm:flex-row sm:justify-between sm:px-4 sm:text-sm">
                <span className="flex items-center gap-2">
                  <Icon name="lock" size={18} className="shrink-0" />
                  This room is read-only until your membership payment goes through.
                </span>
                {onUpdatePayment && (
                  <button
                    type="button"
                    onClick={onUpdatePayment}
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-primary px-4 text-xs font-bold text-on-primary shadow-sm transition-opacity hover:opacity-90 sm:text-sm"
                  >
                    Update payment
                  </button>
                )}
              </div>
            ) : (
              <div className="shrink-0 border-t border-[#E3E8EE] p-3 md:p-4">
                {/* Pending attachment preview + per-file download permission */}
                {pending && (
                  <div className="mb-2 rounded-lg border border-[#E3E8EE] bg-[#F6F8FA] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Icon name={pending.kind === "image" ? "image" : "description"} size={20} className="text-[#5B6472]" />
                      <span className="min-w-0 flex-1 truncate text-sm text-[#1A1F2B]">{pending.name}</span>
                      <button
                        type="button"
                        onClick={() => setPending(null)}
                        aria-label="Remove attachment"
                        className="flex size-6 items-center justify-center rounded-full text-[#5B6472] hover:bg-[#E3E8EE] hover:text-[#1A1F2B]"
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </div>

                    {/* Segmented toggle: View only (default) vs Allow download. */}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold tracking-wide text-[#5B6472] uppercase">Permission</span>
                      <div className="inline-flex rounded-lg bg-[#E3E8EE] p-0.5">
                        {([
                          { key: false, label: "View only", icon: "visibility" },
                          { key: true, label: "Allow download", icon: "download" },
                        ] as const).map((opt) => {
                          const active = pending.downloadAllowed === opt.key;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setPending((p) => (p ? { ...p, downloadAllowed: opt.key } : p))}
                              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                                active ? "bg-primary text-white shadow-sm" : "text-[#5B6472] hover:text-[#1A1F2B]"
                              }`}
                            >
                              <Icon name={opt.icon} size={14} />
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-end gap-2">
                  {/* Hidden file input driven by the paperclip button */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) pickFile(file);
                      e.target.value = ""; // allow re-picking the same file
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Attach file"
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-[#CFD6DF] bg-white text-[#5B6472] transition-colors hover:border-primary hover:text-primary"
                  >
                    <Icon name="attach_file" size={20} />
                  </button>
                  <textarea
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (e.target.value.trim()) onTyping?.();
                      else onStopTyping?.();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        send();
                      }
                    }}
                    rows={1}
                    placeholder={`Write to ${firstName}`}
                    className="max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-lg border border-[#CFD6DF] bg-white px-3 py-2 text-[13.5px] text-[#1A1F2B] outline-none transition-colors placeholder:text-[#8A93A1] focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                  <button
                    type="button"
                    onClick={send}
                    disabled={!draft.trim() && !pending}
                    aria-label="Send message"
                    className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-white transition-colors hover:bg-[#0A49B0] disabled:bg-[#A8BFE8]"
                  >
                    <Icon name="send" size={19} />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right column — desktop only (below lg it opens from the status row's ⓘ). */}
          <aside className="thin-scrollbar hidden w-[280px] shrink-0 overflow-y-auto lg:block">{aside}</aside>
        </div>
      )}

      {/* ---------------- Documents ---------------- */}
      {tab === "documents" && (
        <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto">
          {renderPanel(["documents"])}
        </div>
      )}

      {/* ---------------- Offers ---------------- */}
      {tab === "offers" && (
        <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto">
          {hasOffers ? (
            renderPanel(["offers"])
          ) : (
            <p className="flex items-center gap-2 rounded-[14px] border border-[#E3E8EE] bg-white px-5 py-4 text-[13px] text-[#5B6472]">
              <Icon name="lock" size={16} className="shrink-0" />
              {room.stage < NEGOTIATION_STAGE
                ? "Offers open once the deal reaches Negotiation."
                : "There are no offers for this kind of deal room."}
            </p>
          )}
        </div>
      )}

      {/* ---------------- Activity ---------------- */}
      {tab === "activity" && (
        <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto">
          <ActivityTab dealRoomId={room.id} counterpartyName={cp.name} refreshKey={activityRefreshKey} />
        </div>
      )}

      {/* Below lg the right column opens as a slide-over instead of sitting beside the chat. */}
      <Drawer
        open={mobilePanelOpen}
        onClose={() => setMobilePanelOpen(false)}
        title="Deal Details"
        widthClass="max-w-sm"
        footer={null}
      >
        {mobilePanelOpen && aside}
      </Drawer>

      {/* Watermarked preview modal (shared by chat bubbles + the files drawer). */}
      <DocumentPreviewModal
        s3Key={preview?.s3Key ?? null}
        onClose={() => setPreview(null)}
        title={preview?.name ?? "File Preview"}
        fileName={preview?.name}
        mimeType={preview?.mimeType}
        downloadAllowed={preview?.downloadAllowed ?? false}
        // Hide the browser's native PDF Download/Print toolbar so download is gated
        // solely by our own button (shown only when downloadAllowed).
        hidePdfToolbar
      />

      {/* Close Deal confirmation — replaces the native window.confirm(). */}
      <Modal
        open={closeModalOpen}
        onClose={dismissCloseModal}
        title="Close Deal"
        maxWidthClass="max-w-md"
        bodyClassName="p-4 sm:p-6"
        footer={
          <>
            <button
              type="button"
              onClick={dismissCloseModal}
              disabled={closing}
              className="flex h-11 items-center justify-center rounded-xl border border-outline-variant/50 px-6 font-bold max-sm:px-3 max-sm:text-sm text-on-surface-variant transition-colors hover:bg-surface-container disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmClose}
              disabled={closing || !closeReason}
              className="flex h-11 min-w-[120px] items-center justify-center rounded-xl bg-error px-6 font-bold max-sm:px-3 max-sm:text-sm text-on-error transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {closing ? <Loader size="small" /> : "Close Deal"}
            </button>
          </>
        }
      >
        <p className="mb-4 text-sm text-on-surface-variant">
          Close the deal with {cp.name}? You won&apos;t be able to send or receive messages.
        </p>
        <Select
          label="Reason"
          required
          value={closeReason}
          onChange={setCloseReason}
          options={CLOSE_DEAL_REASONS}
          placeholder="Select a reason"
        />
      </Modal>
    </div>
  );
}
