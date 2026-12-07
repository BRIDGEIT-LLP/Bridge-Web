"use client";

import { Icon } from "@/components/ui/Icon";
import { Loader } from "@/components/common/loader";

interface GoodToKnowProps {
  exporting: boolean;
  onExport: () => void;
}

/** "Good to know" card: how the room behaves, plus the Export conversation action. The
 *  limits quoted here mirror the server's `CHAT_MEDIA_RULES` in `configs/scan.js`. */
export function GoodToKnow({ exporting, onExport }: GoodToKnowProps) {
  return (
    <section className="rounded-[14px] border border-[#E3E8EE] bg-white p-5">
      <h3 className="font-headline text-[15px] font-bold tracking-[-0.01em] text-[#1A1F2B]">Good to know</h3>

      <ul className="mt-3 list-disc space-y-2 pl-5 text-[13px] leading-relaxed text-[#5B6472] marker:text-[#A8B0BC]">
        <li>Share images up to 10 MB, documents and audio up to 25 MB, and video up to 100 MB.</li>
        <li>One tick means delivered, two means read.</li>
        <li>Files are virus-scanned, and previews are watermarked.</li>
      </ul>

      <button
        type="button"
        onClick={onExport}
        disabled={exporting}
        className="mt-4 inline-flex min-h-8 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#CFD6DF] bg-white px-3 text-[12.5px] font-semibold text-primary transition-colors hover:border-primary hover:bg-[#EAF1FC] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {exporting ? <Loader size="small" /> : <Icon name="download" size={15} />}
        {exporting ? "Exporting…" : "Export conversation"}
      </button>
    </section>
  );
}
