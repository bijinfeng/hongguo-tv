import { cleanup, computed, effect, type JSX, linkedSignal, signal, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import type { Store } from '../store';
import {
  afterPersonalLayout,
  createPersonalList,
  createPersonalPageFocus,
  createPersonalRowFocus,
  personalAccountScope,
  type PersonalRowRegister,
} from '../business-row';
import { scrollToAnchor } from '../pages/personal-list';
import { createHistoryPageModel, libraryIdentity, type LibraryItem } from '../pages/history/model';
import { dramaTitle } from '../content-labels';
import { errorMessage } from '../error-messages';
import { type LocalizedText, resolveText, text } from '../i18n';

import { ConfirmDialog, MobileButton } from '../../../ui/src/mobile';

const rowKeyIdentity = (key: string) => {
  const separator = key.indexOf(':');
  if (separator < 0) return '';
  const prefix = key.slice(0, separator);
  return prefix === 'detail' || prefix === 'remove' || prefix === 'select'
    ? key.slice(separator + 1)
    : '';
};
type Confirmation = {
  kind: 'single' | 'selected' | 'clear';
  ids: string[];
  title: LocalizedText;
  source: string;
  index: number;
  inVisit: () => boolean;
};

export type HistoryRegister = PersonalRowRegister;

/** Mobile owns management, selection, confirmations, source action keys and recovery.
 * Committed rows and write jobs still belong to the single Store controller. */
export function createHistoryPageState(props: { store: Store }) {
  const model = createHistoryPageModel(props);
  const statisticsOpen = signal(false);
  const providerFilter = signal('all');
  let submitting = false;
  let cancelLayout = () => {};
  let returnSource: { key: string; owns: () => boolean } | undefined;
  const refs = new Map<string, ViewRef>();
  const category = model.category;
  const favorites = model.favorites;
  const providerView = () => model.providerView(providerFilter());
  const providerOptions = () => providerView().options;
  const providerValue = () => providerView().value;
  const entries = (): LibraryItem[] => providerView().entries;
  const owner = model.owner;
  const present = () => props.store.activePage('history');
  const focus = createPersonalPageFocus({
    scope: () => personalAccountScope(props.store.account(), props.store.library()?.owner_id),
    section: category,
    present,
    intent: props.store.focusGuard,
  });
  // Each retained page has one state lifetime per visit, account and library tab. A local edit
  // stays until that identity changes; data refreshes within the lifetime leave it untouched.
  const stateKey = computed(() => JSON.stringify([present(), focus.scope(), category()]));
  const managing = linkedSignal(() => {
    stateKey();
    return false;
  });
  const confirmation = linkedSignal<Confirmation | undefined>(() => {
    stateKey();
    return undefined;
  });
  const dialogJob = linkedSignal<number | undefined>(() => {
    stateKey();
    return undefined;
  });
  const localErrorText = linkedSignal<LocalizedText | undefined>(() => {
    stateKey();
    return undefined;
  });
  const list = createPersonalList({
    focus,
    items: entries,
    id: libraryIdentity,
    snapshot: props.store.library,
    section: category,
  });
  const rows = createPersonalRowFocus(list.list);
  const enabled = () => focus.active() && model.ownerReady();
  const operation = model.operation;
  const busy = model.busy;
  const otherBusy = model.otherBusy;
  const available = () => enabled() && !busy();
  const availableIds = () => {
    const seen = new Set<string>();
    return entries()
      .map(libraryIdentity)
      .filter((id) => {
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
  };
  let selectedKey: string | undefined;
  let retainedSelection: ReadonlySet<string> = new Set();
  const selected = linkedSignal<ReadonlySet<string>>(() => {
    const key = stateKey();
    const available = new Set(availableIds());
    if (key !== selectedKey) {
      selectedKey = key;
      retainedSelection = new Set();
    } else {
      const next = new Set([...retainedSelection].filter((id) => available.has(id)));
      if (next.size !== retainedSelection.size) retainedSelection = next;
    }
    return retainedSelection;
  });
  const replaceSelected = (ids: Iterable<string>) => {
    selected();
    retainedSelection = new Set(ids);
    selected.set(retainedSelection);
  };
  const selectedIds = () => availableIds().filter((id) => selected().has(id));
  const retryLabel = model.retryLabel;
  const operationMessage = model.operationMessage;
  const queueFocus = (
    key: string,
    owns: () => boolean = focus.stamp().live,
    align: 'center' | 'nearest' = 'center',
  ) => {
    if (!owns()) return;
    const id = rowKeyIdentity(key);
    const index = id ? list.indexOf(id) : -1;
    if (index >= 0 && align === 'center') {
      list.list()?.scrollToIndex({ index, viewPosition: 0.5, animated: false });
    }
    rows.queue(owns, () => (id ? { row: key, align } : { ref: refs.get(key), align }));
  };
  const register = (key: string, ref: ViewRef) => {
    refs.set(key, ref);
    rows.wake();
  };
  const registerDetail = (id: string, ref?: ViewRef, previous?: ViewRef) =>
    rows.register(`detail:${id}`, ref, previous);
  const restoreTop = () => {
    if (entries().length) scrollToAnchor(list.list(), 0, 0);
  };
  const openDetail = async (item: LibraryItem) => {
    props.store.noteFocusIntent();
    if (!model.sourceAvailable(item)) {
      localErrorText.set(text('library.error.providerDisabled'));
      return;
    }
    const source = await list.capture();
    const identity = libraryIdentity(item);
    if (!source?.stamp.live() || !source.ids.includes(identity)) return;
    let returned = false;
    props.store.open(item.drama, () => {
      if (returned || !focus.active() || !source.stamp.current()) return;
      returned = true;
      // The detail may have removed rows. Keep reading from the nearest surviving anchor.
      const destination = list.destination(source.ids, identity);
      if (!list.restoreSource(source)) restoreTop();
      queueFocus(destination ? `detail:${destination}` : 'empty', focus.stamp().live, 'nearest');
    });
  };
  const toggleManaging = async () => {
    props.store.noteFocusIntent();
    const source = await list.capture();
    if (!source?.stamp.live() || !enabled()) return;
    managing.set(!managing());
    replaceSelected([]);
    cancelLayout();
    cancelLayout = afterPersonalLayout(focus, () => {
      if (source.anchor) list.restoreAnchor(source.anchor);
      else restoreTop();
    });
  };
  const closeStatistics = () => {
    const owns = focus.stamp().live;
    statisticsOpen.set(false);
    rows.queue(owns, () => ({ ref: refs.get('statistics') }));
  };
  const close = () => {
    const current = confirmation();
    if (!current) return;
    returnSource = current.inVisit()
      ? { key: current.source, owns: focus.stamp().live }
      : undefined;
    confirmation.set(undefined);
    localErrorText.set(undefined);
  };
  const restoreDialogSource = () => {
    const source = returnSource;
    returnSource = undefined; // Native close and the shared close frame may both call us.
    if (!source?.owns()) return;
    const sourceId = rowKeyIdentity(source.key);
    const availableSource = sourceId
      ? list.indexOf(sourceId) >= 0 && rows.first(source.key)
      : refs.get(source.key);
    const key = operation()?.status === 'partial' || operation()?.status === 'unresolved'
      ? 'retry'
      : busy()
      ? 'manage'
      : availableSource
      ? source.key
      : entries().length
      ? 'manage'
      : 'empty';
    queueFocus(key, source.owns);
  };
  const ask = (kind: Confirmation['kind'], ids: string[], title: LocalizedText, source: string) => {
    if (!available() || !ids.length) return;
    props.store.noteFocusIntent();
    rows.clear();
    returnSource = undefined;
    dialogJob.set(undefined);
    localErrorText.set(undefined);
    confirmation.set({
      kind,
      ids: [...ids],
      title,
      source,
      index: Math.max(
        0,
        entries().findIndex((entry) => ids.includes(libraryIdentity(entry))),
      ),
      inVisit: focus.stamp().inVisit,
    });
  };
  const run = async (retry = false) => {
    const current = confirmation();
    if (submitting || !enabled() || (current && !current.inVisit())) return;
    if (!retry && (!current || !available())) return;
    const job = operation();
    if (retry && (!job || !['partial', 'unresolved'].includes(job.status))) return;
    const index = current?.index
      ?? Math.max(
        0,
        entries().findIndex((entry) =>
          job!.remainingTargets.some(
            (target) =>
              target.providerId === (entry.drama.provider_id ?? 'hongguo')
              && target.seriesId === entry.drama.series_id,
          )
        ),
      );
    submitting = true;
    localErrorText.set(undefined);
    const stamp = focus.stamp();
    try {
      const result = retry
        ? model.retryOperation(job!.id)
        : current!.kind === 'clear'
        ? model.clearRecords()
        : model.removeRecords(current!.ids);
      const id = model.operation()?.id;
      dialogJob.set(id);
      await result;
      if (!stamp.inVisit()) return;
      const settled = operation();
      if (settled?.status !== 'complete' || settled.id !== id) return;
      replaceSelected(selectedIds());
      if (confirmation() !== current || !enabled()) return;
      const items = entries();
      const survivor = items[Math.min(index, items.length - 1)];
      if (!items.length) managing.set(false);
      returnSource = undefined;
      confirmation.set(undefined);
      if (stamp.live()) {
        // Give the native dialog a frame to release focus before scrolling to the survivor.
        cancelLayout();
        cancelLayout = afterPersonalLayout(
          focus,
          () => queueFocus(survivor ? `detail:${libraryIdentity(survivor)}` : 'empty', stamp.live),
        );
      }
    } catch (cause) {
      if (stamp.inVisit()) {
        localErrorText.set(
          errorMessage(
            cause,
            favorites() ? 'errors.operation.favoriteSave' : 'errors.operation.deleteUnconfirmed',
          ),
        );
      }
    } finally {
      submitting = false;
    }
  };
  const retry = (onIntent?: () => void) => {
    props.store.noteFocusIntent();
    onIntent?.();
    void run(true);
  };
  const toggleStatistics = () => {
    props.store.noteFocusIntent();
    if (statisticsOpen()) closeStatistics();
    else statisticsOpen.set(true);
  };
  const changeKind = (value: string | undefined) => {
    if (value === category()) return;
    props.store.noteFocusIntent();
    model.changeKind(value === 'favorites' ? 'favorites' : 'history');
  };
  const changeProvider = (value: string) => {
    if (!providerOptions().some((option) => option.value === value)) return;
    if (providerValue() === value) return;
    props.store.noteFocusIntent();
    replaceSelected([]);
    providerFilter.set(value);
  };
  const select = (id: string, checked: boolean) => {
    props.store.noteFocusIntent();
    const next = new Set(selected());
    if (checked) next.add(id);
    else next.delete(id);
    replaceSelected(next);
  };
  const selectAll = (checked: boolean) => {
    props.store.noteFocusIntent();
    replaceSelected(checked ? availableIds() : []);
  };
  const remove = (item: LibraryItem) =>
    ask(
      'single',
      [libraryIdentity(item)],
      text(favorites() ? 'favorites.confirm.removeOneTitle' : 'history.confirm.removeOneTitle', {
        title: dramaTitle(item.drama.title),
      }),
      `remove:${libraryIdentity(item)}`,
    );
  const removeSelected = () =>
    ask(
      'selected',
      selectedIds(),
      text(
        favorites()
          ? 'favorites.confirm.removeSelectedTitle'
          : 'history.confirm.removeSelectedTitle',
      ),
      'selected',
    );
  const clearAll = () =>
    ask(
      'clear',
      entries().map(libraryIdentity),
      text(favorites() ? 'favorites.confirm.clearTitle' : 'history.confirm.clearTitle'),
      'clear',
    );
  effect(() => {
    if (focus.active()) return;
    rows.clear();
    returnSource = undefined;
    cancelLayout();
  });
  // Layout restoration is imperative; the logical state above resets from the same page identity.
  effect(() => {
    stateKey();
    rows.clear();
    returnSource = undefined;
    cancelLayout();
    if (!present()) return;
    cancelLayout = afterPersonalLayout(focus, () => {
      if (list.anchor()) list.restoreAnchor();
      else restoreTop();
    });
  });
  cleanup(() => {
    cancelLayout();
    refs.clear();
  });
  return {
    category,
    favorites,
    providerFilter: providerValue,
    providerOptions,
    changeProvider,
    filtered: () => providerView().filtered,
    canClearAll: () => providerView().canClearAll,
    entries,
    identity: libraryIdentity,
    providerName: model.providerName,
    sourceAvailable: model.sourceAvailable,
    openSourceSettings: model.openSourceSettings,
    owner,
    present,
    enabled,
    available,
    availableIds,
    selectedIds,
    otherBusy,
    operation,
    retryLabel,
    operationMessage,
    managing,
    selected,
    confirmation,
    dialogJob,
    localError: () => resolveText(localErrorText()),
    statisticsOpen,
    focus,
    register,
    registerRow: rows.register,
    registerDetail,
    /** The page-level control registered under `key`, such as the manage or retry action. */
    ref: (key: string) => refs.get(key),
    list: list.attach,
    statisticsRef: (ref: ViewRef) => register('statistics', ref),
    closeStatistics,
    toggleStatistics,
    changeKind,
    toggleManaging,
    openDetail,
    select,
    selectAll,
    remove,
    removeSelected,
    clearAll,
    close,
    restoreDialogSource,
    queueFocus,
    retry,
    confirm: () =>
      void run(
        operation()?.id === dialogJob()
          && ['partial', 'unresolved'].includes(operation()?.status ?? ''),
      ),
    captureAnchor: list.remember,
    onLayout: rows.wake,
  };
}

export type HistoryPageState = ReturnType<typeof createHistoryPageState>;
export type { LibraryItem } from '../pages/history/model';

export {
  historyItemTestID,
  historyLabel,
  libraryIdentity,
  libraryTabs,
} from '../pages/history/model';

/** Mobile helper API consumed by the existing Library caller during migration. */
export function HistoryOperation(props: { page: HistoryPageState; children: JSX.Element }) {
  const page = props.page;
  const unresolved = () =>
    page.operation()?.status === 'partial' || page.operation()?.status === 'unresolved';
  return (
    <View testID='history-operation' style={{ gap: 12 }}>
      {props.children}
      <If when={unresolved()}>
        <MobileButton
          label={page.retryLabel()}
          testID='history-operation-retry'
          disabled={!page.enabled() || page.operation()?.status === 'pending'}
          onPress={() => page.retry()}
        />
      </If>
    </View>
  );
}

export function HistoryConfirmation(props: { page: HistoryPageState }) {
  const page = props.page;
  const operation = page.operation;
  const confirmation = () => page.confirmation();
  const job = () => operation()?.id === page.dialogJob();
  const unresolved = () => job() && ['partial', 'unresolved'].includes(operation()?.status ?? '');
  const operationError = () => {
    const current = operation();
    return current?.errorText ? resolveText(current.errorText) : (current?.error ?? '');
  };
  return (
    <ConfirmDialog
      testID='history-confirm'
      open={!!confirmation()}
      title={resolveText(confirmation()?.title) || t('history.confirm.defaultTitle')}
      description={page.favorites()
        ? confirmation()?.kind === 'clear'
          ? page.owner()
            ? t('favorites.confirm.clearSyncedDescription')
            : t('favorites.confirm.clearLocalDescription')
          : page.owner()
          ? t('favorites.confirm.removeSyncedDescription')
          : t('favorites.confirm.removeLocalDescription')
        : confirmation()?.kind === 'single'
        ? t('history.confirm.removeSingleDescription')
        : t('history.confirm.removeSelectedDescription', {
          count: confirmation()?.ids.length ?? 0,
        })}
      destructive
      pending={job() && operation()?.status === 'pending'}
      cancelLabel={job() && operation()?.status === 'pending'
        ? t('library.action.close')
        : t('library.action.cancel')}
      confirmLabel={unresolved()
        ? page.retryLabel()
        : confirmation()?.kind === 'clear'
        ? page.favorites() ? t('favorites.clear.action') : t('history.clear.action')
        : page.favorites()
        ? t('favorites.action.remove')
        : confirmation()?.kind === 'single'
        ? t('history.confirm.removeRecord')
        : t('history.confirm.deleteRecords')}
      error={page.localError()
        || (job() && operation()?.status !== 'pending' ? operationError() : '')}
      onOpenChange={({ open }) => {
        if (!open) page.close();
      }}
      returnFocus={page.restoreDialogSource}
      onConfirm={page.confirm}
    />
  );
}
