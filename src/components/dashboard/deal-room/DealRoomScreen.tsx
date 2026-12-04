"use client";

import { DealRoomList } from "./DealRoomList";
import { DEAL_TABS } from "./deal-room-meta";
import type { DealRoom, DealRoomTab } from "./types";

interface DealRoomScreenProps {
  rooms: DealRoom[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  tab: DealRoomTab;
  onTabChange: (t: DealRoomTab) => void;
  onOpen: (room: DealRoom) => void;
}

/**
 * The Deal Rooms list screen — title + intro line, Active/Closed/Archived toggle,
 * then the rooms list. Data-source agnostic (same shape as ConnectionsScreen),
 * so a future live page could render this unchanged.
 */
export function DealRoomScreen({
  rooms,
  loading,
  error,
  onRetry,
  tab,
  onTabChange,
  onOpen,
}: DealRoomScreenProps) {
  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6 md:p-8">
      {/* Page title + intro */}
      <h1 className="font-headline text-xl font-bold tracking-[-0.01em] text-[#1A1F2B]">Deal rooms</h1>
      <p className="mt-4 mb-5 text-[13px] text-[#5B6472]">
        Each room is private to the two of you. Rooms move through four stages: Introduction, Negotiation, Due
        diligence, Closing.
      </p>

      {/* Active / Closed / Archived toggle */}
      <div className="mb-4 inline-flex w-full gap-1 rounded-full bg-surface-container-high p-1 sm:w-auto">
        {DEAL_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => onTabChange(t.key)}
            className={`flex-1 whitespace-nowrap rounded-full px-2 py-2 text-xs font-semibold transition-colors sm:flex-none sm:px-4 sm:text-sm ${
              tab === t.key
                ? "bg-surface-container-lowest text-primary shadow-sm"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="sm:hidden">{t.shortLabel}</span>
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </div>

      {/* List */}
      <DealRoomList rooms={rooms} onOpen={onOpen} loading={loading} error={error} onRetry={onRetry} />
    </div>
  );
}
