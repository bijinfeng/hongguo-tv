import { t } from 'nsh/i18n';
import { computed } from 'nsh';
import { Notice } from '../../../../ui/src/index';
import { errorMessage } from '../../error-messages';
import { playbackTime } from '../../format';
import { resolveText } from '../../i18n';
import { dramaTitle } from '../../content-labels';
import { historyLabel } from '../History';

import type { Library } from '../../../../core-client/src/index';
import type { SourceRestore } from '../../shared/page-contract';
import type { Store } from '../../store';

type Entry = Library['entries'][number];
export type ContinueRailSource = Pick<
  Store,
  | 'library'
  | 'entries'
  | 'watch'
  | 'open'
  | 'openLibrary'
  | 'navigate'
  | 'restoreFocus'
  | 'providerName'
  | 'providerAvailable'
  | 'settingsPage'
>;

/** One projection of the current library. The view supplies only the number of slots it fits. */
export function createContinueRail(store: ContinueRailSource, limit: () => number) {
  const library = store.library;
  const entries = computed(() => store.entries().slice(0, limit()));
  const status = () => {
    // A refresh or failure must not hide already-readable records.
    if (entries().length > 0) return 'ready';
    const state = library.state();
    if (state === 'unresolved' || state === 'pending') return 'pending';
    return state === 'errored' ? 'failed' : 'empty';
  };
  return {
    entries,
    status,
    tile: (entry: () => Entry) => createContinueEntry(store, entry),
    failure: () => resolveText(errorMessage(library.error(), 'errors.operation.recordLoad')),
    retry: () => library.refetch(),
    showAll() {
      store.openLibrary('history');
      store.restoreFocus();
    },
    discover() {
      store.navigate('discover');
      store.restoreFocus();
    },
  };
}

export type ContinueRail = ReturnType<typeof createContinueRail>;

/** The getter belongs to the keyed row, not to a snapshot of its history entry. */
function createContinueEntry(
  store: Pick<Store, 'watch' | 'open' | 'providerName' | 'providerAvailable' | 'settingsPage'>,
  entry: () => Entry,
) {
  const duration = () => entry().duration;
  const position = () => entry().position ?? 0;
  const provider = () => store.providerName(entry().drama.provider_id);
  const available = () => store.providerAvailable(entry().drama.provider_id);
  // A missing duration stays unknown: no bar claims the entry is at the start.
  const known = () => duration() !== undefined && duration()! > 0;
  /** The episode is only named when the record has one; unknown is not episode 1. */
  const episodeNumber = () => entry().episode ?? 0;
  const remaining = () => {
    if (!known()) return '';
    const left = duration()! - position();
    return left > 0 ? playbackTime(left) : '';
  };
  const subtitle = () => {
    if (!available()) return t('home.continue.sourceDisabled');
    const episode = episodeNumber();
    const time = remaining();
    if (episode > 0 && time) return t('home.continue.episodeRemaining', { episode, time });
    if (episode > 0) return t('home.continue.episode', { episode });
    return time ? t('home.continue.remaining', { time }) : '';
  };
  const accessibilityLabel = () => {
    const progress = historyLabel(entry());
    const source = provider();
    return available()
      ? t('home.continue.accessibility', { progress, provider: source })
      : t('home.continue.accessibilityUnavailable', { progress, provider: source });
  };
  return {
    testID: () =>
      (entry().drama.provider_id ?? 'hongguo') === 'hongguo'
        ? `home-continue-${entry().drama.series_id}`
        : `home-continue-${entry().drama.provider_id}-${entry().drama.series_id}`,
    title: () => dramaTitle(entry().drama.title),
    cover: () => entry().drama.cover_fallback || entry().drama.cover,
    provider,
    available,
    subtitle,
    accessibilityLabel,
    duration,
    position,
    known,
    resume: (restore: SourceRestore) => {
      if (available()) store.watch(entry().drama, restore);
      else store.settingsPage();
    },
    detail: (restore: SourceRestore) => {
      if (available()) store.open(entry().drama, restore);
      else store.settingsPage();
    },
    sourceSettings: () => store.settingsPage(),
  };
}

export type ContinueEntry = ReturnType<typeof createContinueEntry>;

/** A failed, still-empty library: say what failed and keep the retry in place. */
export function ContinueFailure(props: { rail: ContinueRail }) {
  return (
    <Notice
      title={t('home.continue.failedTitle')}
      message={props.rail.failure()}
      error
      retry={props.rail.retry}
      testID='home-continue-retry'
    />
  );
}
