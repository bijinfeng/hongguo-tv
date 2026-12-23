import { batch, cleanup, effect, signal, untracked } from 'nsh';
import {
  type Account,
  type captureRequest,
  CoreError,
  readReservations,
  reservationMembership,
  type ReservationMutationRequest,
  type ReservationQuery,
  type ReservationSnapshot,
  type ReservationTarget,
  setReservation,
} from '../../core-client/src/index';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText, text } from './i18n';

type Mutation = {
  target: ReservationTarget;
  enabled: boolean;
  state: 'pending' | 'unknown' | 'unconfirmed';
};
const key = (account: Account | undefined) =>
  account?.logged_in && account.owner_id && account.owner_epoch
    ? JSON.stringify([account.owner_id, account.owner_epoch])
    : '';
const unresolved = (state: Mutation['state']): LocalizedText =>
  state === 'unconfirmed' ? text('reminders.error.unconfirmed') : text('reminders.error.unknown');

/** Online account membership; a lost reply is read back, never automatically posted again. */
export function createReservationState(
  request: ReturnType<typeof captureRequest>,
  account: () => Account | undefined,
  ownsPage: () => boolean,
  visible: () => boolean = ownsPage,
) {
  const snapshot = signal<ReservationSnapshot | undefined>(undefined);
  const loading = signal(false);
  const stale = signal(false);
  const errorText = signal<LocalizedText | undefined>(undefined);
  const mutation = signal<Mutation | undefined>(undefined);
  let scopeKey = '';
  let scope: ReservationQuery | undefined;
  let wasOwned = false;
  let wasVisible = false;
  let disposed = false;
  let revision = 0;
  let operation = 0;
  let readAbort: AbortController | undefined;
  let writeAbort: AbortController | undefined;
  // Page ownership outlives window visibility so accepted writes keep settling in background.
  const owned = () => !disposed && !!scope && ownsPage() && key(account()) === scopeKey;
  // Optional reads pause only when the window is genuinely hidden.
  const readable = () => owned() && visible();
  const cancelRead = () => {
    revision++;
    readAbort?.abort();
    readAbort = undefined;
    loading.set(false);
  };
  const invalidateWrite = () => {
    operation++;
    writeAbort?.abort();
    writeAbort = undefined;
  };
  const refresh = async () => {
    if (!readable() || mutation()?.state === 'pending') return;
    cancelRead();
    const token = revision;
    const expected = { ...scope! };
    const controller = new AbortController();
    readAbort = controller;
    const owns = () => owned() && token === revision && !controller.signal.aborted;
    batch(() => {
      loading.set(true);
      stale.set(!!snapshot() || !!mutation());
      errorText.set(undefined);
    });
    try {
      const next = await readReservations(request, expected, controller.signal);
      if (!owns()) return;
      batch(() => {
        snapshot.set(next);
        stale.set(false);
        const intent = mutation();
        if (intent) {
          const observed = reservationMembership(next, intent.target);
          if (observed === intent.enabled) mutation.set(undefined);
          else errorText.set(unresolved(intent.state));
        }
      });
    } catch (cause) {
      if (owns()) {
        stale.set(true);
        errorText.set(errorMessage(cause, 'errors.operation.reminderLoad'));
      }
    } finally {
      if (owns()) {
        loading.set(false);
        readAbort = undefined;
      }
    }
  };
  const dispatch = async (intent: ReservationMutationRequest) => {
    cancelRead();
    const token = ++operation;
    const controller = new AbortController();
    writeAbort = controller;
    const owns = () => owned() && token === operation && !controller.signal.aborted;
    mutation.set({ target: { ...intent.target }, enabled: intent.enabled, state: 'pending' });
    errorText.set(undefined);
    try {
      const result = await setReservation(request, intent, controller.signal);
      if (!owns()) return;
      batch(() => {
        if (result.snapshot) snapshot.set(result.snapshot);
        stale.set(!result.confirmed);
        if (result.confirmed) mutation.set(undefined);
        else {
          mutation.set({
            target: { ...intent.target },
            enabled: intent.enabled,
            state: 'unconfirmed',
          });
          errorText.set(unresolved('unconfirmed'));
        }
      });
    } catch (cause) {
      if (!owns()) return;
      // These responses reject the command explicitly; a subsequent GET must not turn it into success.
      const definite = cause instanceof CoreError
        && [
          'ACCOUNT_RESERVATION_REJECTED',
          'ACCOUNT_RESERVATION_LOGIN_REQUIRED',
          'ACCOUNT_OWNER_CHANGED',
          'ACCOUNT_IDENTITY_MISMATCH',
          'ACCOUNT_REQUEST_INVALID',
          'ACCOUNT_RESERVATION_BUSY',
        ].includes(cause.code);
      stale.set(true);
      if (definite) {
        mutation.set(undefined);
        errorText.set(errorMessage(cause, 'errors.operation.reminderAction'));
      } else {
        mutation.set({ target: { ...intent.target }, enabled: intent.enabled, state: 'unknown' });
        errorText.set(unresolved('unknown'));
        await refresh();
      }
    } finally {
      if (owns()) writeAbort = undefined;
    }
  };
  effect(() => {
    const next = account();
    const nextKey = key(next);
    const nextOwned = ownsPage();
    const nextVisible = visible();
    untracked(() => {
      if (disposed) return;
      const changed = nextKey !== scopeKey;
      if (changed) {
        cancelRead();
        invalidateWrite();
        scopeKey = nextKey;
        scope = nextKey ? { owner_id: next!.owner_id, owner_epoch: next!.owner_epoch } : undefined;
        batch(() => {
          snapshot.set(undefined);
          mutation.set(undefined);
          stale.set(false);
          errorText.set(undefined);
        });
      }
      if (!nextOwned && wasOwned) {
        cancelRead();
        invalidateWrite();
        const intent = mutation();
        if (intent?.state === 'pending') {
          mutation.set({ ...intent, state: 'unknown' });
          stale.set(true);
          errorText.set(unresolved('unknown'));
        }
      } else if (nextOwned && !nextVisible && wasVisible) {
        // Real background pauses optional reads only; accepted writes continue to settle.
        cancelRead();
      }
      const entering = nextOwned && nextVisible && (!wasOwned || !wasVisible || changed);
      wasOwned = nextOwned;
      wasVisible = nextVisible;
      if (entering && scope) void refresh();
    });
  });
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelRead();
    invalidateWrite();
  };
  cleanup(dispose);
  return {
    snapshot,
    loading,
    stale,
    error: () => resolveText(errorText()),
    mutation,
    busy: () => loading() || !!mutation(),
    membership: (target: ReservationTarget): boolean | undefined =>
      snapshot() && !stale() ? reservationMembership(snapshot()!, target) : undefined,
    refresh,
    async set(target: ReservationTarget, enabled: boolean) {
      if (!readable() || loading() || mutation() || stale() || !snapshot()) return;
      if (reservationMembership(snapshot()!, target) === enabled) return;
      await dispatch({ ...scope!, target: { ...target }, enabled });
    },
    async retry() {
      const intent = mutation();
      if (!readable() || !intent || intent.state === 'pending' || loading()) return;
      const owned = operation;
      await refresh();
      // An explicit retry targets the saved absolute intent, even after opening a different calendar item or season.
      if (!readable() || owned !== operation || mutation() !== intent || stale()) return;
      await dispatch({ ...scope!, target: { ...intent.target }, enabled: intent.enabled });
    },
    dispose,
  };
}
