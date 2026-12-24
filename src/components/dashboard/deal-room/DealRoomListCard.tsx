"use client";

import { Icon } from "@/components/ui/Icon";
import { ConnectionAvatar } from "@/components/dashboard/connections/ConnectionsList";
import { agoLabel } from "@/lib/connections";
import { internalRoleLabel } from "@/lib/roles";
import type { DealRoom } from "./types";

/** List-card stage labels (index-aligned with the room's `stage`). The chat page's own
 *  stepper keeps its labels — the list uses the shorter prototype wording. */
const LIST_STAGES = ["Introduction", "Due diligence", "Negotiation", "Closing"] as const;

const BLUE = "#0C56D0";
const TRACK = "#E3E8EE";

interface DealRoomListCardProps {
  room: DealRoom;
  onOpen: (room: DealRoom) => void;
}

/**
 * One deal-room card (prototype): avatar, name + Verified pill and last-activity time,
 * "Role, Company · City", a 4-segment stage progress bar with labels, and the latest
 * message with its sender. The whole card is the button that opens the room.
 */
export function DealRoomListCard({ room, onOpen }: DealRoomListCardProps) {
  const { counterparty: cp, lastMessage } = room;
  const closed = room.status === "CLOSED";

  const meta = [
    `${internalRoleLabel(cp.role)}${cp.company ? `, ${cp.company}` : ""}`,
    cp.city || cp.country,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      onClick={() => onOpen(room)}
      className="flex w-full min-w-0 flex-col gap-3 rounded-[14px] border border-[#E3E8EE] bg-white px-[18px] py-4 text-left transition-shadow hover:shadow-md"
    >
      {/* Header: avatar, name + badges, meta — time pinned right */}
      <div className="flex items-start gap-3.5">
        <ConnectionAvatar name={cp.name} size={36} photoKey={cp.photoKey} />

        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 font-headline text-[15px] font-bold tracking-[-0.01em] text-[#1A1F2B]">
            <span className="truncate">{cp.name}</span>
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
            {room.unread > 0 && (
              <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary font-body text-[10px] font-bold text-white">
                {room.unread}
              </span>
            )}
          </h3>
          <p className="truncate text-[13px] text-[#5B6472]">{meta}</p>
        </div>

        <span className="shrink-0 text-xs text-[#5B6472]">{agoLabel(room.lastActivityAt)}</span>
      </div>

      {/* Stage progress — reached segments filled, current label emphasised */}
      <div className="grid grid-cols-4 gap-2" role="img" aria-label={`Stage: ${LIST_STAGES[room.stage] ?? LIST_STAGES[0]}`}>
        {LIST_STAGES.map((label, i) => {
          const reached = i <= room.stage;
          const current = i === room.stage;
          return (
            <div key={label} className="min-w-0">
              <div className="h-[3px] rounded-full" style={{ backgroundColor: reached ? BLUE : TRACK }} />
              <p
                className={`mt-2 break-words text-[10px] leading-tight min-[400px]:text-xs sm:truncate ${current ? "font-semibold" : ""}`}
                style={{ color: current ? BLUE : reached ? "#1A1F2B" : "#5B6472" }}
              >
                {label}
              </p>
            </div>
          );
        })}
      </div>

      {/* Latest message + who sent it */}
      <p className="truncate text-[13px] text-[#5B6472]">
        {lastMessage ? (
          <>
            {lastMessage.mine ? "You" : lastMessage.senderName || cp.name}: {lastMessage.text}
          </>
        ) : (
          "No messages yet"
        )}
      </p>
    </button>
  );
}
