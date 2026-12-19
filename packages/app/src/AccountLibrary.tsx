import { cleanup, computed, linkedSignal, signal } from 'nsh';
import { t } from 'nsh/i18n';
import { errorMessage } from './error-messages';
import { type LocalizedText, resolveText } from './i18n';
import { observeAccountLibraryState } from './account-library-observer';

import type { GuestHistoryImportResult } from '../../core-client/src/index';

import type { Store } from './store';

type ImportSource = {
  scope: string;
  owns: () => boolean;
  restore: (source: 'import' | 'history') => void;
};

/** The library action state for one account page. The Store still owns every admitted command. */
export function createAccountLibrary(
  store: Store,
  guards: { active: () => boolean; signedIn: () => boolean },
) {
  const { active, signedIn } = guards;
  const busy = signal<'sync' | 'import' | undefined>(undefined);
  let returnSource: ImportSource | undefined;
  let disposed = false;
  const account = store.account;
  const scope = () => {
    const snapshot = account();
    return JSON.stringify([snapshot?.owner_id, snapshot?.owner_epoch]);
  };
  const scopeKey = computed(scope);
  const actionKey = computed(() => JSON.stringify([scopeKey(), active(), signedIn()]));
  const confirmation = linkedSignal<string | undefined>(() => {
    actionKey();
    return undefined;
  });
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
  const blocked = () => !!busy() || store.account.loading();
  const available = () => account()?.guest_history?.available ?? 0;
  const syncState = () => account()?.sync.state;
  observeAccountLibraryState(store, active);
  cleanup(() => {
    disposed = true;
  });
  const refreshReturnGuard = () => {
    if (returnSource?.scope === scope() && active()) returnSource.owns = store.focusGuard();
  };
  const runSync = async () => {
    if (blocked() || !signedIn()) return;
    const owned = scope();
    busy.set('sync');
    failureText.set(undefined);
    try {
      await store.accountCommand({ action: 'sync' });
    } catch (cause) {
      if (!disposed && scope() === owned) {
        failureText.set(errorMessage(cause, 'errors.operation.sync'));
      }
    } finally {
      if (!disposed) busy.set(undefined);
    }
  };
  const runImport = async () => {
    const owned = confirmation();
    if (!owned || owned !== scope() || blocked() || !active() || !signedIn()) return;
    refreshReturnGuard();
    busy.set('import');
    failureText.set(undefined);
    result.set(undefined);
    reconciled.set(false);
    try {
      const imported = await store.importGuestHistory();
      if (!disposed && scope() === owned) {
        result.set(imported);
        reconciled.set(imported === undefined);
        confirmation.set(undefined);
      }
    } catch (cause) {
      if (!disposed && scope() === owned) {
        failureText.set(errorMessage(cause, 'errors.operation.mergeUnconfirmed'));
      }
    } finally {
      if (!disposed) busy.set(undefined);
    }
  };
  /** Validate the source; only the mounted view knows which nodes are focusable. */
  const returnImportFocus = () => {
    const source = returnSource;
    returnSource = undefined;
    if (source && !disposed && active() && source.scope === scope() && source.owns()) {
      source.restore(available() > 0 ? 'import' : 'history');
    }
  };
  return {
    signedIn,
    title: () => (signedIn() ? t('library.title.signedIn') : t('library.title.local')),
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
    failureShown: () => !!failureText() && !confirmation(),
    retryFailure: () => void store.refreshAccountLibraryState().catch(() => {}),
    openLibrary(kind: 'history' | 'favorites') {
      store.openLibrary(kind);
      store.restoreFocus();
    },
    openImport(restore: ImportSource['restore']) {
      failureText.set(undefined);
      const owned = scope();
      returnSource = { scope: owned, owns: store.focusGuard(), restore };
      confirmation.set(owned);
    },
    closeImport() {
      refreshReturnGuard();
      confirmation.set(undefined);
    },
    importHistory: () => void runImport(),
    importOpen: () => !!confirmation(),
    importing: () => busy() === 'import',
    importDisabled: blocked,
    importActionLabel: () => t('library.import.action', { count: available() }),
    importDescription: () => t('library.import.description', { count: available() }),
    returnImportFocus,
  };
}

export type AccountLibraryState = ReturnType<typeof createAccountLibrary>;
