"use client";

import { Icon } from "@/components/ui/Icon";
import { useFilePreview } from "@/lib/useFilePreview";
import { clockTime } from "./deal-room-meta";
import type { DealAttachment, DealMessage, PreviewableFile } from "./types";

/** Human-readable file size, e.g. "1.4 MB". */
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Attachment({
  file,
  mine,
  onPreview,
}: {
  file: DealAttachment;
  mine: boolean;
  onPreview?: (file: PreviewableFile) => void;
}) {
  // Clicking opens the watermarked preview modal (needs a server s3Key; freshly-picked
  // or demo attachments without one simply don't open).
  const open = () => onPreview?.(file);

  // `file.url` is only set for a locally-picked file pending upload (composer). Server
  // messages carry "" (see DealAttachment.url) and need the watermarked preview fetched
  // by s3Key instead — same endpoint the preview modal already uses.
  const needsFetch = file.kind === "image" && !file.url && !!file.s3Key;
  const { url: fetchedUrl, loading } = useFilePreview(needsFetch ? file.s3Key! : null);
  const imageSrc = file.url || fetchedUrl;

  if (file.kind === "image") {
    return (
      <button type="button" onClick={open} className="mb-1.5 block w-full" aria-label={`Preview ${file.name}`}>
        {imageSrc ? (
          // eslint-disable-next-line @next/next/no-img-element -- object URL / server preview, not a static asset
          <img src={imageSrc} alt={file.name} className="max-h-56 w-full rounded-lg object-cover" />
        ) : (
          <div
            className={`flex h-40 w-full items-center justify-center rounded-lg ${
              mine ? "bg-on-primary/15" : "bg-surface-container-high"
            }`}
          >
            <Icon
              name={loading ? "hourglass_empty" : "image"}
              size={28}
              className={mine ? "text-on-primary" : "text-on-surface-variant"}
            />
          </div>
        )}
      </button>
    );
  }
  const ext = (file.name.split(".").pop() ?? "").slice(0, 4).toUpperCase();
  return (
    <button
      type="button"
      onClick={open}
      className={`mb-1.5 flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition-opacity hover:opacity-90 ${
        mine ? "border-white/25 bg-white/15" : "border-[#E3E8EE] bg-[#F6F8FA]"
      }`}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-white text-[10px] font-bold tracking-wide text-primary">
        {ext || <Icon name="description" size={18} />}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold">{file.name}</span>
        <span className={`block text-[11px] ${mine ? "text-white/75" : "text-[#5B6472]"}`}>
          {formatSize(file.size)}
        </span>
      </span>
    </button>
  );
}

interface MessageBubbleProps {
  message: DealMessage;
  /** Open the watermarked preview modal for this message's attachment. */
  onPreview?: (file: PreviewableFile) => void;
}

/**
 * A single chat message (prototype): mine are a solid primary bubble on the right,
 * theirs a bordered white bubble on the left. The time — plus the delivered / seen
 * ticks on my messages — sits inside the bubble, bottom-right.
 */
export function MessageBubble({ message, onPreview }: MessageBubbleProps) {
  const mine = message.sender === "me";

  return (
    <div className={`flex w-full ${mine ? "justify-end" : "justify-start"}`}>
      {/* maxWidth via inline style, NOT a Tailwind arbitrary class: this Turbopack +
          Tailwind v4 setup doesn't generate arbitrary percentage max-w utilities. */}
      <div
        style={{ maxWidth: "80%", overflowWrap: "anywhere", wordBreak: "break-word" }}
        className={`min-w-0 rounded-[10px] px-3 py-2 ${
          mine ? "bg-primary text-white" : "border border-[#E3E8EE] bg-white text-[#1A1F2B]"
        }`}
      >
        {message.attachment && <Attachment file={message.attachment} mine={mine} onPreview={onPreview} />}
        {message.text && <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap">{message.text}</p>}
        <div className={`mt-1 flex items-center justify-end gap-1 text-[11px] ${mine ? "text-white/75" : "text-[#5B6472]"}`}>
          <span>{clockTime(message.at)}</span>
          {mine && (
            <Icon
              name={message.read ? "done_all" : "done"}
              size={15}
              className={message.read ? "text-white" : "text-white/70"}
              aria-label={message.read ? "Seen" : "Delivered"}
            />
          )}
        </div>
      </div>
    </div>
  );
}
