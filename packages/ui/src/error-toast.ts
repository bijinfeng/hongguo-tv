import { context, effect } from 'nsh';
import { toast } from 'nsh-longbridge';

/** The desktop shell opts into transient errors. Other hosts use contextual feedback. */
export const ErrorToasts = context(false);

let nextId = 0;

/** One toast per mounted feedback source. Clearing an error allows the next attempt to report it again. */
export function useErrorToast(
  message: () => string | undefined,
  options?: () => { title?: string; testID?: string },
) {
  const enabled = ErrorToasts();
  if (!enabled) return false;
  const id = `hongguo-error-${++nextId}`;
  let previous = '';
  effect(() => {
    const next = message()?.trim() ?? '';
    if (next === previous) return;
    previous = next;
    // Let the Toaster own its exit. Dismissing during a source teardown can run
    // outside the Web host's reactive runtime.
    if (!next) return;
    const { title, testID } = options?.() ?? {};
    void toast(title || next, {
      id,
      kind: 'error',
      description: title ? next : undefined,
      testID,
    });
  });
  return true;
}
