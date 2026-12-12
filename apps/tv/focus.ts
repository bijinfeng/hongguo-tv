import { host } from 'nsh';
import { subscribeFocusEvents, type FocusEventListen } from '@hongguo/app/tv';

/** Public Android focus IDs, forwarded without UI or business decisions. */
export function subscribeFocus(receive: (id: string | undefined) => void) {
  const listen: FocusEventListen = (name, listener) => host.on(name, listener);
  return subscribeFocusEvents(listen, receive);
}
