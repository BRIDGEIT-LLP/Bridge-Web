/**
 * Copies text to the clipboard, falling back to the legacy execCommand route
 * when the async Clipboard API is unavailable or refuses (e.g. no document
 * focus, or a context the browser doesn't consider secure) — the Clipboard
 * API silently throwing was why the "Copy" button in "Vouch for someone"
 * looked like it did nothing even though manual select + Ctrl-C worked fine.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy route below.
    }
  }

  if (typeof document === "undefined") return false;

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  let succeeded = false;
  try {
    succeeded = document.execCommand("copy");
  } catch {
    succeeded = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return succeeded;
}
