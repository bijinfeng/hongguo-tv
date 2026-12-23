import { batch, cleanup, effect, signal, untracked } from 'nsh';
import {
  type Account,
  type captureRequest,
  CoreError,
  markNotificationRead,
  type NotificationMarkReadRequest,
  type NotificationSnapshot,
  readNotifications,
} from '../../core-client/src/index';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText, text } from './i18n';

type Mutation = {
  id?: string;
  all: boolean;
  state: 'pending' | 'unknown';
};
const key = (account: Account | undefined) =>
  account?.logged_in && account.owner_id && account.owner_epoch
    ? JSON.stringify([account.owner_id, account.owner_epoch])
    : '';
const unresolved = (): LocalizedText => text('notifications.error.unknown');

/** Foreground-only local notification state. A lost POST is never replayed automatically. */
export function createNotificationsState(
  request: ReturnType<typeof captureRequest>,
  account: () => Account | undefined,
  ownsPage: () => boolean,
  visible: () => boolean = ownsPage,
) {
  const snapshot = signal<NotificationSnapshot | undefined>(undefined);
  const loading = signal(false);
  const stale = signal(false);
  const errorText = signal<LocalizedText | undefined>(undefined);
  const mutation = signal<Mutation | undefined>(undefined);
  let scopeKey = '';
  let scope: { owner_id: string; owner_epoch: string } | undefined;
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
      stale.set(!!snapshot());
      errorText.set(undefined);
    });
    try {
      const next = await readNotifications(request, expected, controller.signal);
      if (!owns()) return;
      batch(() => {
        snapshot.set(next);
        stale.set(next.stale);
        errorText.set(next.error ? text('notifications.error.refresh') : undefined);
        mutation.set(undefined);
      });
    } catch (cause) {
      if (owns()) {
        stale.set(true);
        errorText.set(errorMessage(cause, 'errors.operation.notificationLoad'));
      }
    } finally {
      if (owns()) {
        loading.set(false);
        readAbort = undefined;
      }
    }
  };
  const dispatch = async (intent: NotificationMarkReadRequest) => {
    cancelRead();
    const token = ++operation;
    const controller = new AbortController();
    writeAbort = controller;
    const all = intent.all === true;
    mutation.set({ id: intent.id, all, state: 'pending' });
    errorText.set(undefined);
    const owns = () => owned() && token === operation && !controller.signal.aborted;
    try {
      const next = await markNotificationRead(request, intent, controller.signal);
      if (!owns()) return;
      batch(() => {
        snapshot.set(next);
        stale.set(next.stale);
        errorText.set(next.error ? text('notifications.error.refresh') : undefined);
        mutation.set(undefined);
      });
    } catch (cause) {
      if (!owns()) return;
      if (
        cause instanceof CoreError
        && [
          'ACCOUNT_NOTIFICATION_LOGIN_REQUIRED',
          'ACCOUNT_OWNER_CHANGED',
          'ACCOUNT_NOTIFICATION_INVALID_READ',
          'ACCOUNT_REQUEST_INVALID',
        ].includes(cause.code)
      ) {
        mutation.set(undefined);
        stale.set(true);
        errorText.set(errorMessage(cause, 'errors.operation.notificationAction'));
      } else {
        mutation.set({ id: intent.id, all, state: 'unknown' });
        stale.set(true);
        errorText.set(unresolved());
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
        const pending = mutation();
        if (pending?.state === 'pending') {
          mutation.set({ ...pending, state: 'unknown' });
          stale.set(true);
          errorText.set(unresolved());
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
    unreadCount: () => snapshot()?.unread_count,
    refresh,
    markRead(id: string) {
      if (!readable() || loading() || mutation() || !scope || !id) return Promise.resolve();
      return dispatch({ ...scope, id });
    },
    markAllRead() {
      if (!readable() || loading() || mutation() || !scope) return Promise.resolve();
      return dispatch({ ...scope, all: true });
    },
    async retry() {
      const pending = mutation();
      if (!readable() || !pending || pending.state === 'pending' || loading()) return;
      await refresh();
    },
    dispose,
  };
}
