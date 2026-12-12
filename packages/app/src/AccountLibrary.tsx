import { signal, effect, cleanup } from 'nsh';
import { errorMessage } from './error-messages';
import { observeAccountLibraryState } from './account-library-observer';

import type { GuestHistoryImportResult } from '@hongguo/core-client';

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
  const confirmation = signal<string | undefined>(undefined);
  const busy = signal<'sync' | 'import' | undefined>(undefined);
  const failure = signal('');
  const result = signal<GuestHistoryImportResult | undefined>(undefined);
  const reconciled = signal(false);
  let returnSource: ImportSource | undefined;
  let disposed = false;
  const account = store.account;
  const scope = () => {
    const snapshot = account();
    return JSON.stringify([snapshot?.owner_id, snapshot?.owner_epoch]);
  };
  const blocked = () => !!busy() || store.account.loading();
  const available = () => account()?.guest_history?.available ?? 0;
  const syncState = () => account()?.sync.state;
  let previousScope = scope();
  effect(() => {
    const next = scope();
    if (next !== previousScope) {
      previousScope = next;
      confirmation.set(undefined);
      failure.set('');
      result.set(undefined);
      reconciled.set(false);
    }
    if (!active() || !signedIn()) confirmation.set(undefined);
  });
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
    failure.set('');
    try {
      await store.accountCommand({ action: 'sync' });
    } catch (cause) {
      if (!disposed && scope() === owned) failure.set(errorMessage(cause, '同步未完成，请重试'));
    } finally {
      if (!disposed) busy.set(undefined);
    }
  };
  const runImport = async () => {
    const owned = confirmation();
    if (!owned || owned !== scope() || blocked() || !active() || !signedIn()) return;
    refreshReturnGuard();
    busy.set('import');
    failure.set('');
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
      if (!disposed && scope() === owned)
        failure.set(errorMessage(cause, '合并结果尚未确认，请重试'));
    } finally {
      if (!disposed) busy.set(undefined);
    }
  };
  /** Validate the source; only the mounted view knows which nodes are focusable. */
  const returnImportFocus = () => {
    const source = returnSource;
    returnSource = undefined;
    if (source && !disposed && active() && source.scope === scope() && source.owns())
      source.restore(available() > 0 ? 'import' : 'history');
  };
  return {
    signedIn,
    title: () => (signedIn() ? '我的片库' : '本机片库'),
    syncLabel: () => {
      const sync = account()?.sync;
      if (sync?.state === 'syncing') return '正在同步';
      if (sync?.state === 'error') return sync.error || '同步未完成';
      if (sync?.pending) return `${sync.pending} 项待同步`;
      return sync?.last_sync ? '已同步' : '尚未同步';
    },
    syncActionLabel: () => (syncState() === 'error' ? '重试同步' : '立即同步'),
    syncPending: () => busy() === 'sync' || syncState() === 'syncing',
    syncDisabled: () => blocked() || syncState() === 'syncing',
    sync: () => void runSync(),
    available,
    resultMessage: () => {
      const imported = result();
      if (!imported) return '';
      if (imported.remaining)
        return `已合并 ${imported.imported} 条记录，还剩 ${imported.remaining} 条可合并。`;
      return imported.imported ? `已合并 ${imported.imported} 条记录。` : '没有可合并的新记录。';
    },
    reconciled,
    failure,
    failureShown: () => !!failure() && !confirmation(),
    retryFailure: () => void store.refreshAccountLibraryState().catch(() => {}),
    openLibrary(kind: 'history' | 'favorites') {
      store.openLibrary(kind);
      store.restoreFocus();
    },
    openImport(restore: ImportSource['restore']) {
      failure.set('');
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
    importActionLabel: () => `合并登录前观看记录（${available()}）`,
    importDescription: () =>
      `将合并 ${available()} 条较新的观看记录，保留原观看时间和游客记录。合并后会同步到当前账号，不包含收藏。`,
    returnImportFocus,
  };
}

export type AccountLibraryState = ReturnType<typeof createAccountLibrary>;
