import { useEffect, useRef } from "react";

/** How much of a card must be on screen, and for how long, before it counts as shown. */
const VISIBLE_RATIO = 0.5;
const VISIBLE_MS = 1000;

/**
 * Ref for a card: calls `onShown` once per mount, when the card has really been on screen
 * (half of it, for a second, in a visible tab) rather than only rendered below the fold.
 */
export function useShownOnce<T extends HTMLElement>(onShown: () => void) {
  const ref = useRef<T>(null);
  const callback = useRef(onShown);
  useEffect(() => {
    callback.current = onShown;
  }, [onShown]);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let onScreen = false;
    const update = () => {
      clearTimeout(timer);
      if (!onScreen || document.visibilityState !== "visible") return;
      timer = setTimeout(() => {
        stop();
        callback.current();
      }, VISIBLE_MS);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry.isIntersecting;
        update();
      },
      { threshold: VISIBLE_RATIO },
    );
    const stop = () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };

    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return stop;
  }, []);

  return ref;
}
