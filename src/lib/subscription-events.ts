/**
 * Tiny pub/sub so the sidebar's trial/grace card can refresh the moment a
 * checkout succeeds, not just on a role change or remount (see
 * PaymentFailedSidebarCard, which otherwise only re-fetches on [role]).
 * Not wired to cancel/reactivate: neither changes whether the sidebar card
 * shows anything (it only renders for 'grace'/'trial', and cancel/reactivate
 * only toggle cancel_at_period_end on an 'active' subscription), so emitting
 * there wouldn't change what the card displays.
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
