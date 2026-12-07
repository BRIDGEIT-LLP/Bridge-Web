"use client";

import { Icon } from "@/components/ui/Icon";
import { AsyncState } from "@/components/ui/AsyncState";
import { agoLabel } from "@/lib/connections";
import type { SharedFileItem } from "@/services/deal-room.service";
import { DEAL_STAGES, stageIndexFromValue } from "./deal-room-meta";
import type { PreviewableFile } from "./types";

/** The vault opens once the deal reaches this stage index (Stage 3 · Due diligence). */
const VAULT_OPENS_AT = 2;

const CARD = "rounded-[14px] border border-[#E3E8EE] bg-white p-5";

interface DocumentsTabProps {
  /** Every file in the room (newest first), fetched by the owner. */
  files: SharedFileItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** 0-based index of the stage the deal is currently in. */
  currentStage: number;
  /** Open the watermarked preview modal for a file. */
  onPreview: (file: PreviewableFile) => void;
}

/** "PDF" / "DOCX" badge text from a file name. */
const extOf = (name: string) => (name.split(".").pop() ?? "").slice(0, 4).toUpperCase();

/** One file row: type badge, name, "Who · when". */
function FileRow({ file, onPreview }: { file: SharedFileItem; onPreview: (file: PreviewableFile) => void }) {
  const who = file.by === "You" ? "You" : file.by.split(" ")[0] || file.by;
  return (
    <button
      type="button"
      onClick={() => onPreview(file)}
      className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-[#F6F8FA]"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#EAF1FC] text-[10px] font-bold tracking-wide text-primary">
        {file.kind === "image" ? <Icon name="image" size={18} /> : extOf(file.name) || <Icon name="description" size={18} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-[#1A1F2B]">{file.name}</span>
        <span className="block truncate text-xs text-[#5B6472]">
          {who} · {agoLabel(file.at)}
        </span>
      </span>
    </button>
  );
}

/**
 * Documents tab (prototype): a "Document vault" that only opens at Due diligence — a
 * locked "Not open yet" state before that — beside a "Shared in conversation" list of
 * every file sent in the chat. Files carry the stage they were shared under, so the
 * vault lists what was shared from Due diligence onward.
 */
export function DocumentsTab({ files, loading, error, onRetry, currentStage, onPreview }: DocumentsTabProps) {
  const vaultOpen = currentStage >= VAULT_OPENS_AT;
  const vaultFiles = files.filter((f) => stageIndexFromValue(f.stage) >= VAULT_OPENS_AT);
  const opensAtLabel = `Stage ${VAULT_OPENS_AT + 1}, ${DEAL_STAGES[VAULT_OPENS_AT]}`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      {/* Document vault */}
      <section className={CARD}>
        <h3 className="font-headline text-[15px] font-bold tracking-[-0.01em] text-[#1A1F2B]">Document vault</h3>
        <p className="mt-1 text-[13px] text-[#5B6472]">
          {vaultOpen ? `Open — files shared from ${DEAL_STAGES[VAULT_OPENS_AT]} onward.` : `Opens at ${opensAtLabel}.`}
        </p>

        {!vaultOpen ? (
          <div className="flex flex-col items-center px-4 py-10 text-center">
            <span className="grid size-11 place-items-center rounded-xl bg-[#EAF1FC] text-primary">
              <Icon name="lock" size={22} />
            </span>
            <p className="mt-3 text-[15px] font-semibold text-[#1A1F2B]">Not open yet</p>
            <p className="mt-1.5 max-w-md text-[13px] text-[#5B6472]">
              Move the room to {DEAL_STAGES[VAULT_OPENS_AT]} when you&apos;re both ready. Until then, share files in
              the conversation.
            </p>
          </div>
        ) : (
          <div className="mt-2">
            <AsyncState
              loading={loading}
              error={error}
              isEmpty={vaultFiles.length === 0}
              emptyIcon="folder_off"
              emptyText="No documents in the vault yet. Files you share in the conversation now appear here."
              onRetry={onRetry}
            >
              <ul className="divide-y divide-[#E3E8EE]">
                {vaultFiles.map((f) => (
                  <li key={f.messageId}>
                    <FileRow file={f} onPreview={onPreview} />
                  </li>
                ))}
              </ul>
            </AsyncState>
          </div>
        )}
      </section>

      {/* Shared in conversation */}
      <section className={`${CARD} self-start`}>
        <h3 className="border-b border-[#E3E8EE] pb-3 font-headline text-[15px] font-bold tracking-[-0.01em] text-[#1A1F2B]">
          Shared in conversation
        </h3>
        <AsyncState
          loading={loading}
          error={error}
          isEmpty={files.length === 0}
          emptyIcon="folder_off"
          emptyText="No files shared yet."
          onRetry={onRetry}
        >
          <ul className="divide-y divide-[#E3E8EE]">
            {files.map((f) => (
              <li key={f.messageId}>
                <FileRow file={f} onPreview={onPreview} />
              </li>
            ))}
          </ul>
        </AsyncState>
      </section>
    </div>
  );
}
