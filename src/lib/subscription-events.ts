/**
 * Tiny pub/sub so the sidebar's trial/grace card can refresh the moment a
 * subscription actually changes (checkout success, cancel, reactivate), not
 * just on a role change or remount (see PaymentFailedSidebarCard, which
 * otherwise only re-fetches on [role]).
 */

type Listener = () => void;

const listeners = new Set<Listener>();

export function emitSubscriptionChanged(): void {
  listeners.forEach((listener) => listener());
}

/** Returns an unsubscribe function. */
export function onSubscriptionChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
