import { batch, cleanup, effect, signal, untracked } from 'nsh';
import {
  CoreError,
  readFollow,
  setFollow,
  type Account,
  type FollowMutationRequest,
  type FollowQuery,
  type FollowSnapshot,
  type captureRequest,
} from '@hongguo/core-client';
import { errorMessage } from './error-messages';
import { resolveText, text, type LocalizedText } from './i18n';

type Mutation = {
  series_id: string;
  enabled: boolean;
  state: 'pending' | 'unknown' | 'unconfirmed';
};
const key = (account: Account | undefined) =>
  account?.logged_in && account.owner_id && account.owner_epoch
    ? JSON.stringify([account.owner_id, account.owner_epoch])
    : '';
const unresolved = (state: Mutation['state']): LocalizedText =>
  state === 'unconfirmed' ? text('following.error.unconfirmed') : text('following.error.unknown');

/** Online account membership; a lost reply is read back, never automatically posted again. */
export function createFollowState(
  request: ReturnType<typeof captureRequest>,
  account: () => Account | undefined,
  active: () => boolean,
) {
  const snapshot = signal<FollowSnapshot | undefined>(undefined);
  const loading = signal(false);
  const stale = signal(false);
  const errorText = signal<LocalizedText | undefined>(undefined);
  const mutation = signal<Mutation | undefined>(undefined);
  let scopeKey = '';
  let scope: FollowQuery | undefined;
  let visible = false;
  let disposed = false;
  let revision = 0;
  let operation = 0;
  let readAbort: AbortController | undefined;
  let writeAbort: AbortController | undefined;
  const available = () => !disposed && !!scope && active() && key(account()) === scopeKey;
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
    if (!available() || mutation()?.state === 'pending') return;
    cancelRead();
    const owned = revision;
    const expected = { ...scope! };
    const controller = new AbortController();
    readAbort = controller;
    const owns = () => available() && owned === revision && !controller.signal.aborted;
    batch(() => {
      loading.set(true);
      stale.set(!!snapshot() || !!mutation());
      errorText.set(undefined);
    });
    try {
      const next = await readFollow(request, expected, controller.signal);
      if (!owns()) return;
      batch(() => {
        snapshot.set(next);
        stale.set(false);
        const intent = mutation();
        if (intent) {
          const observed = next.items.some((item) => item.series_id === intent.series_id);
          if (observed === intent.enabled) mutation.set(undefined);
          else errorText.set(unresolved(intent.state));
        }
      });
    } catch (cause) {
      if (owns()) {
        stale.set(true);
        errorText.set(errorMessage(cause, 'errors.operation.followLoad'));
      }
    } finally {
      if (owns()) {
        loading.set(false);
        readAbort = undefined;
      }
    }
  };
  const dispatch = async (intent: FollowMutationRequest) => {
    cancelRead();
    const owned = ++operation;
    const controller = new AbortController();
    writeAbort = controller;
    const owns = () => available() && owned === operation && !controller.signal.aborted;
    mutation.set({ series_id: intent.series_id, enabled: intent.enabled, state: 'pending' });
    errorText.set(undefined);
    try {
      const result = await setFollow(request, intent, controller.signal);
      if (!owns()) return;
      batch(() => {
        if (result.snapshot) snapshot.set(result.snapshot);
        stale.set(!result.confirmed);
        if (result.confirmed) mutation.set(undefined);
        else {
          mutation.set({
            series_id: intent.series_id,
            enabled: intent.enabled,
            state: 'unconfirmed',
          });
          errorText.set(unresolved('unconfirmed'));
        }
      });
    } catch (cause) {
      if (!owns()) return;
      // These responses reject the command explicitly; a subsequent GET must not turn it into success.
      const definite =
        cause instanceof CoreError &&
        [
          'ACCOUNT_FOLLOW_REJECTED',
          'ACCOUNT_FOLLOW_LOGIN_REQUIRED',
          'ACCOUNT_OWNER_CHANGED',
          'ACCOUNT_IDENTITY_MISMATCH',
          'ACCOUNT_REQUEST_INVALID',
          'ACCOUNT_FOLLOW_BUSY',
        ].includes(cause.code);
      stale.set(true);
      if (definite) {
        mutation.set(undefined);
        errorText.set(errorMessage(cause, 'errors.operation.followAction'));
      } else {
        mutation.set({ series_id: intent.series_id, enabled: intent.enabled, state: 'unknown' });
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
    const nextVisible = active();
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
      if (!nextVisible && visible) {
        cancelRead();
        invalidateWrite();
        if (snapshot()) stale.set(true);
        const intent = mutation();
        if (intent?.state === 'pending') {
          mutation.set({ ...intent, state: 'unknown' });
          stale.set(true);
          errorText.set(unresolved('unknown'));
        }
      }
      const entering = nextVisible && (!visible || changed);
      visible = nextVisible;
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
    membership: (seriesId: string): boolean | undefined =>
      key(account()) === scopeKey && snapshot() && !stale()
        ? snapshot()!.items.some((item) => item.series_id === seriesId)
        : undefined,
    refresh,
    async set(seriesId: string, enabled: boolean) {
      if (!available() || loading() || mutation() || stale() || !snapshot()) return;
      if (snapshot()!.items.some((item) => item.series_id === seriesId) === enabled) return;
      await dispatch({ ...scope!, series_id: seriesId, enabled });
    },
    async retry() {
      const intent = mutation();
      if (!available() || !intent || intent.state === 'pending' || loading()) return;
      const owned = operation;
      await refresh();
      // An explicit retry targets the saved absolute intent, even after opening a different detail.
      if (!available() || owned !== operation || mutation() !== intent || stale()) return;
      await dispatch({ ...scope!, series_id: intent.series_id, enabled: intent.enabled });
    },
    dispose,
  };
}
