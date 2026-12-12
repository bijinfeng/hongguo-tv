export type FocusEventName = 'focus-identity' | 'focus-intent';
export type FocusEventListener = (value: unknown) => void;
export type FocusEventListen = (name: FocusEventName, listener: FocusEventListener) => () => void;

/**
 * Adapt the Android host's two focus channels to the store's neutral focus source. The mapping
 * deliberately owns no host or UI state, so the production entry can provide the host listener.
 */
export function subscribeFocusEvents(
  listen: FocusEventListen,
  receive: (id: string | undefined) => void,
): () => void {
  const identity = listen('focus-identity', (value) => {
    if (typeof value === 'string') receive(value);
  });
  const intent = listen('focus-intent', () => receive(undefined));
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    identity();
    intent();
  };
}
