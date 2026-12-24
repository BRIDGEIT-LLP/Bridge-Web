"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/modal/Modal";
import { ConnectionAvatar } from "@/components/dashboard/connections/ConnectionsList";
import { internalRoleLabel } from "@/lib/roles";
import { getCurrentUserId } from "@/lib/jwt";
import { DEAL_STAGES, DEAL_STAGE_INFO, stageHint, stageIndexFromValue } from "./deal-room-meta";
import type { DealRoom } from "./types";

const BLUE = "#0C56D0";
const TRACK = "#E3E8EE";

interface DealRoomHeaderCardProps {
  room: DealRoom;
  /** Deal is closed — stage actions are disabled. */
  closed: boolean;
  /** True once the room is on the final pipeline stage — nothing further to request. */
  isLastStage: boolean;
  /** Investor and startup room (changes the Negotiation hint copy). */
  hasOffersTab: boolean;
  /** Ask the counterparty to move to the next stage. */
  onRequestNextStage: () => void;
  /** Accept the counterparty's pending stage-update request. */
  onAcceptStage: () => void;
  /** Reject the counterparty's pending stage-update request. */
  onRejectStage: () => void;
}

/**
 * Top card of the deal room (prototype): counterparty avatar + name + Verified pill +
 * "Role, Company · City", the primary "Move to <next stage>" action, the four-segment
 * "Stage N · Label" bar, and a one-line hint for the current stage.
 *
 * Owns the whole stage-change interaction: a confirm modal before requesting, a live
 * Accept/Reject modal when the counterparty's request arrives, and inline Accept/Reject
 * buttons as the fallback (a request already pending on page load doesn't pop the modal).
 */
export function DealRoomHeaderCard({
  room,
  closed,
  isLastStage,
  hasOffersTab,
  onRequestNextStage,
  onAcceptStage,
  onRejectStage,
}: DealRoomHeaderCardProps) {
  const { counterparty: cp } = room;
  const pending = room.pendingStageRequest;
  // Is the pending request mine (waiting on them) or theirs (I can accept/reject)?
  const iRequested = pending != null && pending.requestedByUserId === getCurrentUserId();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [respondOpen, setRespondOpen] = useState(false);
  /** Which pending-request id we've already auto-popped the modal for, so dismissing it
   *  (or a re-render) doesn't reopen the same request. */
  const autoShownRef = useRef<string | null>(null);
  /** A request already pending on mount came from the initial REST fetch, NOT a live
   *  socket arrival — suppress its popup so a days-old request doesn't re-interrupt the
   *  recipient on every page open. Only requests that appear AFTER mount pop the modal. */
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!pending) {
      autoShownRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- drives the auto-open modal
      setRespondOpen(false);
      initializedRef.current = true;
      return;
    }
    if (!initializedRef.current) {
      initializedRef.current = true;
      autoShownRef.current = pending.id;
      return;
    }
    if (!iRequested && !closed && autoShownRef.current !== pending.id) {
      autoShownRef.current = pending.id;
      setRespondOpen(true);
    }
  }, [pending, iRequested, closed]);

  const mode = respondOpen ? "respond" : confirmOpen ? "confirm" : null;
  const requestedLabel = DEAL_STAGES[stageIndexFromValue(pending?.requestedStage)] ?? "the next stage";
  const nextLabel = DEAL_STAGES[room.stage + 1];

  const meta = [
    `${internalRoleLabel(cp.role)}${cp.company ? `, ${cp.company}` : ""}`,
    cp.city || cp.country,
  ]
    .filter(Boolean)
    .join(" · ");

  // Same profile page the Requests screen opens.
  const profileHref =
    cp.userId && cp.roleId && cp.companyId
      ? `/dashboard/profile/${cp.userId}?roleId=${cp.roleId}&companyId=${cp.companyId}`
      : null;

  // On narrow or short screens the stage names and hint are folded away to leave
  // room for the conversation; this opens them.
  const [stagesOpen, setStagesOpen] = useState(false);

  const dismiss = () => {
    setConfirmOpen(false);
    setRespondOpen(false);
  };

  return (
    <>
      <div className="shrink-0 rounded-[14px] border border-[#E3E8EE] bg-white px-4 py-4 compact:py-3 sm:px-5">
        {/* Counterparty + the stage action */}
        <div className="flex flex-wrap items-start gap-3 sm:gap-3.5">
          <ConnectionAvatar name={cp.name} size={40} photoKey={cp.photoKey} />

          <div className="min-w-0 flex-1">
            <h2 className="flex flex-wrap items-center gap-2 font-headline text-base font-bold tracking-[-0.01em] text-[#1A1F2B]">
              {profileHref ? (
                <Link href={profileHref} title="View profile" className="truncate hover:text-primary hover:underline">
                  {cp.name}
                </Link>
              ) : (
                <span className="truncate">{cp.name}</span>
              )}
              {cp.isVerified && (
                <span
                  title="KYC verified by Bridge"
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#EAF1FC] px-2 py-0.5 font-body text-[11px] font-semibold leading-normal tracking-normal text-primary"
                >
                  <Icon name="shield" size={12} />
                  Verified
                </span>
              )}
              {closed && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#F1F3F6] px-2 py-0.5 font-body text-[11px] font-semibold leading-normal tracking-normal text-[#5B6472]">
                  <Icon name="lock" size={12} />
                  Closed
                </span>
              )}
            </h2>
            <p className="truncate text-[13px] text-[#5B6472]">{meta}</p>
          </div>

          {!closed && (
            <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:flex-nowrap">
              {pending && !iRequested ? (
                <>
                  <button
                    type="button"
                    onClick={onRejectStage}
                    className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-[#CFD6DF] bg-white px-3 text-[12.5px] font-semibold text-[#5B6472] transition-colors hover:border-error/50 hover:text-error max-sm:shrink-0"
                  >
                    <Icon name="close" size={15} />
                    Reject
                  </button>
                  <button
                    type="button"
                    onClick={onAcceptStage}
                    className="inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0A49B0] max-sm:flex-1"
                  >
                    <Icon name="check" size={15} />
                    Accept move to {requestedLabel}
                  </button>
                </>
              ) : (
                !isLastStage && (
                  <button
                    type="button"
                    onClick={() => setConfirmOpen(true)}
                    disabled={iRequested}
                    className="inline-flex min-h-8 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-primary px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#0A49B0] max-sm:flex-1 disabled:cursor-not-allowed disabled:bg-[#A8BFE8]"
                  >
                    {iRequested ? "Waiting for them to accept…" : `Move to ${nextLabel}`}
                  </button>
                )
              )}
            </div>
          )}
        </div>

        {/* Stage bar — reached segments filled, current one emphasised */}
        <div className="mt-4 grid grid-cols-4 gap-2 compact:mt-3" role="img" aria-label={`Stage ${room.stage + 1}: ${DEAL_STAGES[room.stage]}`}>
          {DEAL_STAGES.map((label, i) => {
            const reached = i <= room.stage;
            const current = i === room.stage;
            return (
              <div key={label} className="min-w-0" title={DEAL_STAGE_INFO[i]}>
                <div className="h-[3px] rounded-full" style={{ backgroundColor: reached ? BLUE : TRACK }} />
                <p
                  className={`mt-2 break-words text-[10px] leading-tight min-[400px]:text-xs sm:truncate ${current ? "font-semibold" : ""} ${stagesOpen ? "" : "compact:hidden"}`}
                  style={{ color: current ? BLUE : reached ? "#1A1F2B" : "#5B6472" }}
                >
                  Stage {i + 1} · {label}
                </p>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setStagesOpen((v) => !v)}
          aria-expanded={stagesOpen}
          className="mt-2 hidden w-full items-center justify-between gap-2 text-left text-xs font-semibold compact:flex"
          style={{ color: BLUE }}
        >
          <span>
            Stage {room.stage + 1} of {DEAL_STAGES.length} · {DEAL_STAGES[room.stage]}
          </span>
          <Icon name={stagesOpen ? "expand_less" : "expand_more"} size={18} />
        </button>

        <p className={`mt-3 text-[13px] text-[#5B6472] ${stagesOpen ? "" : "compact:hidden"}`}>
          {stageHint(room.stage, hasOffersTab)}
        </p>
      </div>

      {/* One reused modal: the requester's "confirm before requesting" prompt AND the
          recipient's real-time Accept/Reject on an incoming request (mode-switched). */}
      <Modal
        open={mode !== null}
        onClose={dismiss}
        title={mode === "respond" ? "Stage Change Request" : `Move to ${nextLabel ?? "the next stage"}?`}
        maxWidthClass="max-w-sm"
        footer={
          mode === "respond" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onRejectStage();
                  setRespondOpen(false);
                }}
                disabled={closed}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-outline-variant/50 font-bold text-on-surface-variant transition-colors hover:border-error/50 hover:text-error disabled:opacity-50"
              >
                <Icon name="close" size={16} />
                Reject
              </button>
              <button
                type="button"
                onClick={() => {
                  onAcceptStage();
                  setRespondOpen(false);
                }}
                disabled={closed}
                className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl cta-gradient font-bold text-on-primary disabled:opacity-50"
              >
                <Icon name="check" size={16} />
                Accept
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex h-11 flex-1 items-center justify-center rounded-xl border border-outline-variant/50 font-bold text-on-surface-variant transition-colors hover:bg-surface-container"
              >
                No
              </button>
              <button
                type="button"
                onClick={() => {
                  onRequestNextStage();
                  setConfirmOpen(false);
                }}
                className="flex h-11 flex-1 items-center justify-center rounded-xl cta-gradient font-bold text-on-primary"
              >
                Yes
              </button>
            </>
          )
        }
      >
        {mode === "respond" ? (
          <p className="text-sm text-on-surface-variant">
            {cp.name} wants to move this deal to{" "}
            <span className="font-semibold text-on-surface">{requestedLabel}</span>. Do you accept?
          </p>
        ) : (
          <p className="text-sm text-on-surface-variant">
            Do you want to ask {cp.name} to move this deal to{" "}
            <span className="font-semibold text-on-surface">{nextLabel ?? "the next stage"}</span>?
          </p>
        )}
      </Modal>
    </>
  );
}
