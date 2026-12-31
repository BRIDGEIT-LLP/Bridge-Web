"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Loader } from "@/components/common/loader";

/** Caps the canvas resolution: sharper than this costs a phone a lot of memory for little gain. */
const MAX_PIXEL_RATIO = 2;

/**
 * Draws every page of a PDF onto canvases, for phones and tablets: Chrome on
 * Android can't show a PDF inside an <iframe> (it shows an "Open" placeholder),
 * and Safari on iOS shows only the first page. There is no toolbar, so a
 * view-only file stays view-only. Mount with `key={url}` so a new file starts fresh.
 */
export function PdfPages({ url }: { url: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;

    const render = async () => {
      // The legacy build also runs on older mobile browsers. Imported here so it
      // loads only when a PDF is opened, and never on the server.
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      if (cancelled) return;

      const task = pdfjs.getDocument({ url });
      destroy = () => void task.destroy();
      const pdf = await task.promise;

      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      for (let number = 1; number <= pdf.numPages && !cancelled; number += 1) {
        const page = await pdf.getPage(number);
        const fit = container.clientWidth / page.getViewport({ scale: 1 }).width;
        const viewport = page.getViewport({ scale: fit * ratio });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.className = "w-full rounded-lg bg-white shadow-sm";
        await page.render({ canvas, viewport }).promise;
        if (cancelled) return;
        container.appendChild(canvas);
        setLoading(false);
      }
    };

    render().catch(() => {
      // Destroying the task on close also rejects it; only real failures are shown.
      if (cancelled) return;
      setFailed(true);
      setLoading(false);
    });

    return () => {
      cancelled = true;
      destroy?.();
      container.replaceChildren();
    };
  }, [url]);

  return (
    <div>
      <div ref={containerRef} className="flex flex-col gap-3" />
      {loading && (
        <div className="flex h-64 items-center justify-center">
          <Loader size="large" className="text-primary" />
        </div>
      )}
      {failed && (
        <div className="flex h-64 flex-col items-center justify-center gap-2 text-center">
          <Icon name="error" size={32} className="text-error" />
          <span className="text-sm font-medium text-error">Couldn&apos;t display this PDF.</span>
        </div>
      )}
    </div>
  );
}
