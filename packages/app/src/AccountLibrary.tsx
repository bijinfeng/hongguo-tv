import { cleanup, computed, effect, linkedSignal, signal } from 'nsh';
import { t } from 'nsh/i18n';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText } from './i18n';
import { observeAccountLibraryState } from './account-library-observer';

import type { GuestHistoryImportResult } from '../../core-client/src/index';
import type { Store } from './store';

/** Scoped library operations only. Target views own confirmation, navigation and focus. */
export function createAccountLibrary(
  store: Store,
  guards: { active: () => boolean; signedIn: () => boolean },
) {
  const active = guards.active;
  const signedIn = guards.signedIn;
  const busy = signal<'sync' | 'import' | undefined>(undefined);
  let disposed = false;
  let operation: { owner: string; controller: AbortController } | undefined;
  const account = store.account;
  const scope = () => {
    const snapshot = account();
    return JSON.stringify([snapshot?.owner_id, snapshot?.owner_epoch]);
  };
  const scopeKey = computed(scope);
  const failureText = linkedSignal<LocalizedText | undefined>(() => {
    scopeKey();
    return undefined;
  });
  const result = linkedSignal<GuestHistoryImportResult | undefined>(() => {
    scopeKey();
    return undefined;
  });
  const reconciled = linkedSignal(() => {
    scopeKey();
    return false;
  });
  const blocked = () => disposed || !active() || !signedIn() || !!busy() || account.loading();
  const available = () => account()?.guest_history?.available ?? 0;
  const syncState = () => account()?.sync.state;
  observeAccountLibraryState(store, active);
  effect(() => {
    const ready = active() && signedIn();
    const owner = scopeKey();
    if (!ready || (operation && operation.owner !== owner)) operation?.controller.abort();
  });
  cleanup(() => {
    disposed = true;
    operation?.controller.abort();
  });
  const runSync = async () => {
    if (blocked()) return;
    const current = { owner: scope(), controller: new AbortController() };
    operation = current;
    busy.set('sync');
    failureText.set(undefined);
    try {
      await store.accountCommand({ action: 'sync' }, current.controller.signal);
    } catch (cause) {
      if (
        !disposed && active() && !current.controller.signal.aborted && scope() === current.owner
      ) {
        failureText.set(errorMessage(cause, 'errors.operation.sync'));
      }
    } finally {
      if (operation === current) operation = undefined;
      if (!disposed) busy.set(undefined);
    }
  };
  const runImport = async (owned: string): Promise<boolean> => {
    if (owned !== scope() || blocked()) return false;
    const current = { owner: owned, controller: new AbortController() };
    operation = current;
    busy.set('import');
    failureText.set(undefined);
    result.set(undefined);
    reconciled.set(false);
    try {
      // The Store reconciles already-admitted writes even if this view no longer accepts a receipt.
      const imported = await store.importGuestHistory(current.controller.signal);
      if (!disposed && active() && !current.controller.signal.aborted && scope() === owned) {
        result.set(imported);
        reconciled.set(imported === undefined);
        return true;
      }
    } catch (cause) {
      if (!disposed && active() && !current.controller.signal.aborted && scope() === owned) {
        failureText.set(errorMessage(cause, 'errors.operation.mergeUnconfirmed'));
      }
    } finally {
      if (operation === current) operation = undefined;
      if (!disposed) busy.set(undefined);
    }
    return false;
  };
  return {
    signedIn,
    ownerKey: scopeKey,
    title: () => signedIn() ? t('library.title.signedIn') : t('library.title.local'),
    syncLabel: () => {
      const sync = account()?.sync;
      if (sync?.state === 'syncing') return t('library.sync.syncing');
      if (sync?.state === 'error') return t('library.sync.incomplete');
      if (sync?.pending) return t('library.sync.pending', { count: sync.pending });
      return sync?.last_sync ? t('library.sync.synced') : t('library.sync.notSynced');
    },
    syncActionLabel: () =>
      syncState() === 'error' ? t('library.sync.retry') : t('library.sync.now'),
    syncPending: () => busy() === 'sync' || syncState() === 'syncing',
    syncDisabled: () => blocked() || syncState() === 'syncing',
    sync: () => void runSync(),
    available,
    resultMessage: () => {
      const imported = result();
      if (!imported) return '';
      if (imported.remaining) {
        return t('library.import.resultRemaining', {
          imported: imported.imported,
          remaining: imported.remaining,
        });
      }
      return imported.imported
        ? t('library.import.result', { imported: imported.imported })
        : t('library.import.resultNone');
    },
    reconciled,
    failure: () => resolveText(failureText()),
    clearFailure: () => failureText.set(undefined),
    retryFailure() {
      if (disposed || !active()) return;
      const owned = scope();
      void store.refreshAccountLibraryState(() => !disposed && active() && scope() === owned).catch(
        () => {},
      );
    },
    /** The target confirms this opaque owner identity; no callback or view ref enters the DTO. */
    importHistory: runImport,
    importing: () => busy() === 'import',
    importDisabled: blocked,
    importActionLabel: () => t('library.import.action', { count: available() }),
    importDescription: () => t('library.import.description', { count: available() }),
  };
}

export type AccountLibraryState = ReturnType<typeof createAccountLibrary>;
