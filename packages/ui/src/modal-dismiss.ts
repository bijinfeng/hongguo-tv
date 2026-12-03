import { effect, cleanup, keymap } from 'nsh';

export function bindModalEscape(open: () => boolean, close: () => void) {
  effect(() => {
    if (open()) cleanup(keymap.bind('escape', close, { when: 'notEditing' }));
  });
}
