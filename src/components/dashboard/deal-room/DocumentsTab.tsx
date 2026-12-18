"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { AsyncState } from "@/components/ui/AsyncState";
import { toast } from "sonner";
import { Modal } from "@/components/modal/Modal";
import { agoLabel } from "@/lib/connections";
import { downloadDealRoomDocument } from "@/services/deal-room.service";
import type { ApiError } from "@/lib/axios";
import type { SharedFileItem } from "@/services/deal-room.service";
import { DEAL_STAGES } from "./deal-room-meta";
import type { PreviewableFile } from "./types";

/** The vault opens once the deal reaches this stage index (Stage 3 · Due diligence). */
const VAULT_OPENS_AT = 1;

const CARD = "rounded-[14px] border border-[#E3E8EE] bg-white p-5";

interface DocumentsTabProps {
  dealRoomId: string;
  /** Every file in the room (newest first), fetched by the owner. */
  files: SharedFileItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** Vault documents (deal_room_document) — separate from the chat files above. */
  vaultDocs: SharedFileItem[];
  vaultLoading: boolean;
  vaultError: string | null;
  onVaultRetry: () => void;
  /** Upload one document to the vault. */
  onUploadVaultDocument: (file: File, downloadAllowed: boolean) => void | Promise<void>;
  /** The room is closed — no more uploads. */
  closed: boolean;
  /** 0-based index of the stage the deal is currently in. */
  currentStage: number;
  /** Open the watermarked preview modal for a file. */
  onPreview: (file: PreviewableFile) => void;
}

/** "PDF" / "DOCX" badge text from a file name. */
const extOf = (name: string) => (name.split(".").pop() ?? "").slice(0, 4).toUpperCase();

/** Download a vault document through the permission-checked endpoint and save it. */
async function downloadFile(dealRoomId: string, file: SharedFileItem) {
  try {
    const blob = await downloadDealRoomDocument(dealRoomId, file.messageId);
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoking straight away can cancel the save in some browsers.
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  } catch (err) {
    toast.error((err as ApiError)?.message ?? "Couldn't download the file.");
  }
}

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(Math.round(bytes / 1024), 1)} KB`;

/** One file row: type badge, name, "Who · when". `vault` adds size, the restriction and View / Download actions. */
function FileRow({
  file,
  onPreview,
  vault = false,
  dealRoomId = "",
}: {
  file: SharedFileItem;
  onPreview: (file: PreviewableFile) => void;
  vault?: boolean;
  dealRoomId?: string;
}) {
  const who = file.by === "You" ? "You" : file.by.split(" ")[0] || file.by;
  const whoLabel = file.byRole ? `${who} (${file.byRole})` : who;
  const badge = (
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#EAF1FC] text-[10px] font-bold tracking-wide text-primary">
      {file.kind === "image" ? <Icon name="image" size={18} /> : extOf(file.name) || <Icon name="description" size={18} />}
    </span>
  );

  if (!vault) {
    return (
      <button
        type="button"
        onClick={() => onPreview(file)}
        className="flex w-full items-center gap-3 py-3 text-left transition-colors hover:bg-[#F6F8FA]"
      >
        {badge}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold text-[#1A1F2B]">{file.name}</span>
          <span className="block truncate text-xs text-[#5B6472]">
            {whoLabel} · {agoLabel(file.at)}
          </span>
        </span>
      </button>
    );
  }

  // The uploader can always save their own file; the other party only if it was shared as "Download".
  const canDownload = file.downloadAllowed || file.by === "You";
  return (
    <div className="flex items-center gap-3 py-3">
      {badge}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-[#1A1F2B]">{file.name}</span>
        <span className="block truncate text-xs text-[#5B6472]">
          {whoLabel} · {agoLabel(file.at)} · {formatSize(file.size)} · {file.downloadAllowed ? "Download allowed" : "View only"}
        </span>
      </span>
      <button
        type="button"
        onClick={() => onPreview(file)}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold text-[#5B6472] transition-colors hover:bg-[#F6F8FA] hover:text-primary"
      >
        <Icon name="visibility" size={16} />
        View
      </button>
      {canDownload && (
        <button
          type="button"
          onClick={() => downloadFile(dealRoomId, file)}
          aria-label={`Download ${file.name}`}
          title="Download"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-[#5B6472] transition-colors hover:bg-[#F6F8FA] hover:text-primary"
        >
          <Icon name="download" size={17} />
        </button>
      )}
    </div>
  );
}

/**
 * Documents tab (prototype): a "Document vault" that only opens at Due diligence — a
 * locked "Not open yet" state before that — beside a "Shared in conversation" list of
 * every file sent in the chat. The vault is backed by its own table (deal_room_document),
 * so its documents never mix with chat attachments.
 */
export function DocumentsTab({
  dealRoomId,
  files,
  loading,
  error,
  onRetry,
  vaultDocs,
  vaultLoading,
  vaultError,
  onVaultRetry,
  onUploadVaultDocument,
  closed,
  currentStage,
  onPreview,
}: DocumentsTabProps) {
  const vaultOpen = currentStage >= VAULT_OPENS_AT;
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  // The picked file waits here while the uploader chooses the restriction.
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [downloadAllowed, setDownloadAllowed] = useState(false);

  const handlePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setDownloadAllowed(false);
    setPendingFile(file);
  };

  const confirmUpload = async () => {
    if (!pendingFile || uploading) return;
    setUploading(true);
    try {
      await onUploadVaultDocument(pendingFile, downloadAllowed);
      setPendingFile(null);
    } finally {
      setUploading(false);
    }
  };
  const opensAtLabel = `Stage ${VAULT_OPENS_AT + 1}, ${DEAL_STAGES[VAULT_OPENS_AT]}`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      {/* Document vault */}
      <section className={CARD}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-headline text-[15px] font-bold tracking-[-0.01em] text-[#1A1F2B]">Document vault</h3>
            <p className="mt-1 text-[13px] text-[#5B6472]">
              {vaultOpen ? "Open for due diligence. Every download is watermarked." : `Opens at ${opensAtLabel}.`}
            </p>
          </div>
          {vaultOpen && !closed && (
            <>
              <input ref={inputRef} type="file" hidden onChange={handlePick} />
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-[12.5px] font-semibold text-on-primary transition-opacity hover:opacity-90"
              >
                <Icon name="upload_file" size={15} />
                Add document
              </button>
            </>
          )}
        </div>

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
              loading={vaultLoading}
              error={vaultError}
              isEmpty={vaultDocs.length === 0}
              emptyIcon="folder_off"
              emptyText="No documents in the vault yet. Upload one to share it securely."
              onRetry={onVaultRetry}
            >
              <ul className="divide-y divide-[#E3E8EE]">
                {vaultDocs.map((f) => (
                  <li key={f.messageId}>
                    <FileRow file={f} onPreview={onPreview} vault dealRoomId={dealRoomId} />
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

      {/* Restriction chooser — shown after picking a file, before it is added to the vault */}
      <Modal
        open={pendingFile !== null}
        onClose={() => (uploading ? undefined : setPendingFile(null))}
        closeDisabled={uploading}
        maxWidthClass="max-w-md"
        headerBorder={false}
        headerContent={
          <div className="min-w-0 flex-1">
            <h2 className="font-headline text-lg font-bold text-on-surface sm:text-xl">Who can download it?</h2>
            <p className="mt-1 truncate text-sm text-on-surface-variant">{pendingFile?.name}</p>
          </div>
        }
        footer={
          <>
            <button
              type="button"
              disabled={uploading}
              onClick={() => setPendingFile(null)}
              className="flex h-10 items-center justify-center rounded-lg border border-outline-variant/50 px-5 text-sm font-semibold text-primary transition-colors hover:bg-surface-container disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={confirmUpload}
              className="flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dim disabled:opacity-60"
            >
              {uploading ? "Adding…" : "Add to vault"}
            </button>
          </>
        }
      >
        <div role="radiogroup" aria-label="Who can download it" className="flex flex-col gap-3">
          {[
            { value: false, title: "View only", text: "They can read it in the room but not download it." },
            { value: true, title: "Download", text: "They get a copy watermarked with their name, company and the time." },
          ].map((opt) => {
            const active = downloadAllowed === opt.value;
            return (
              <button
                key={opt.title}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setDownloadAllowed(opt.value)}
                className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                  active ? "border-primary bg-[#EAF1FC]" : "border-outline-variant/50 hover:bg-surface-container-low"
                }`}
              >
                <span className={`block text-sm font-bold ${active ? "text-primary" : "text-on-surface"}`}>{opt.title}</span>
                <span className="mt-0.5 block text-[13px] text-on-surface-variant">{opt.text}</span>
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}
