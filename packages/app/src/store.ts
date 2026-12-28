import type { InputRef } from 'nsh-ui';
import { batch, cleanup, effect, lifecycle, resource, signal, untracked, type ViewRef } from 'nsh';
import type { ProductTarget } from '../../ui/src/index';
import { createNavStack } from 'nsh/base';
import {
  type Account,
  type AccountCommand,
  type AccountCommandResult,
  captureRequest,
  CoreError,
  type Drama,
  type Episode,
  type GuestHistoryImportResult,
  type HistoryChange,
  libraryDrama,
  type ProviderCapabilities,
  type ProviderPluginChange,
  type SearchDiscovery,
} from '../../core-client/src/index';
import { createRecentSearches } from './recent-searches';
import { createLibraryState } from './library-state';
import { createFollowState } from './follow-state';
import { createReservationState } from './reservation-state';
import { createNotificationsState } from './notifications-state';
import { createSearchSuggestions } from './search-suggestions';
import { createProviderRegistry } from './provider-registry';
import { createProviderSearch } from './search-catalog';
import { dramaIdentity } from './content-identity';
import { createSettings } from './settings';
import type { SettingsPanel } from './pages/settings/content';
import { createPlaybackDiagnostics } from './playback-diagnostics';
import { setDiagnosticsConsent } from './diagnostics';
import { validateSearchInput } from './search-input';
import { type LocalizedText, resolveText } from './i18n';
import { createCategory } from './category';
import { createCalendar } from './calendar';
import { createRankings } from './rankings';
import { isPlaybackCommand, type PlaybackCommand, type PlaybackCommandSource } from './playback';
import { createWatchStatisticsState } from './watch-statistics-state';
import { resolveResumeTarget } from './resume-target';
import { windowFocused, windowVisible } from './window-visibility';
import {
  type BackContext,
  createCompatibilityPolicy,
  resolveBackPreflight,
  type TargetPolicy,
} from './navigation-policy';

// Native focus adapters report stable public IDs; undefined is a newer user navigation intent.
export type FocusSource = (receive: (id: string | undefined) => void) => () => void;

export type Section =
  | 'home'
  | 'mine'
  | 'discover'
  | 'search'
  | 'calendar'
  | 'rankings'
  | 'history'
  | 'following'
  | 'reservations'
  | 'notifications';
export type PageProviderKey = 'home' | 'discover' | 'calendar' | 'rankings';
export type Route =
  | { name: 'browse' }
  | { name: 'detail'; drama: Drama }
  | { name: 'actor'; providerId: string; actorId: string; title: string }
  | { name: 'player'; drama: Drama; episode: Episode; backgroundContinuation?: boolean }
  | { name: 'account'; openLogin?: boolean }
  | { name: 'settings'; panel?: SettingsPanel }
  | { name: 'stats' };

/** One navigation stack and resource lifetime per mounted application. */
export function createStore(
  target: ProductTarget,
  subscribePlayerCommands?: PlaybackCommandSource,
  subscribeFocus?: FocusSource,
  policy?: TargetPolicy,
) {
  const request = captureRequest();
  const nav = createNavStack<Route>([{ name: 'browse' }]);
  const targetPolicy = policy ?? createCompatibilityPolicy(target);
  // The host owns the reporter, so turning the switch on asks it first and keeps its refusal.
  const settings = createSettings({
    applyDiagnosticsConsent: setDiagnosticsConsent,
    defaultAutoUpdate: target !== 'mobile',
  });
  const playbackDiagnostics = createPlaybackDiagnostics();
  const section = signal<Section>('home');
  const exitConfirmation = signal(false);
  const libraryKind = signal<'history' | 'favorites'>('history');
  const mobileLibraryTab = signal<'history' | 'favorites' | 'following' | 'reservations'>(
    'history',
  );
  const libraryManaging = signal(false);
  const activePage = (name: Section) =>
    nav.routes().at(-1)?.name === 'browse' && section() === name;
  const playing = () => nav.routes().at(-1)?.name === 'player';
  const sources = new Map<number, () => void>();
  let watchRevision = 0;
  let watchAbort: AbortController | undefined;
  const cancelWatch = () => {
    watchRevision++;
    watchAbort?.abort();
    watchAbort = undefined;
  };
  cleanup(cancelWatch);
  // Root personal pages share a route depth; detail-card sources must not replace Mine's origin.
  let personalReturn: (() => void) | undefined;
  /** The TV update dialog is app-root state: it can open over any page, including from home. */
  const updateDialogOpen = signal(false);
  let updateDialogRestore: (() => void) | undefined;
  // One automatic prompt per session; the user decides about the same candidate afterwards.
  let updateAutoPrompted = false;
  const primary = new Map<Section | 'settings', ViewRef>();
  let frame = 0;
  let focusIntent = 0;
  let pendingPrimary: { name: Section; intent: number; epoch?: string } | undefined;
  const hostFocus = signal('');
  if (subscribeFocus) {
    cleanup(
      subscribeFocus((id) => {
        // A focus intent announces a move (key or touch) before the host picks its target; the
        // later focus-identity reports where focus actually landed. Clearing the identity here
        // would dismiss an open editor before a remote Down could reach its own suggestion row.
        if (id === undefined) focusIntent++;
        else hostFocus.set(id);
      }),
    );
  }
  let searchInput: InputRef | undefined;
  let playerCheckpoint: (() => void) | undefined;
  let playerBack: (() => void) | undefined;
  let calendarBack: (() => boolean) | undefined;
  let settingsBack: (() => boolean) | undefined;
  let playerCommand: ((command: PlaybackCommand) => void) | undefined;
  // Listen for the app lifetime so a command on a browse page cannot queue for a future player.
  if (subscribePlayerCommands) {
    cleanup(
      subscribePlayerCommands((command) => {
        if (playing() && isPlaybackCommand(command)) playerCommand?.(command);
      }),
    );
  }
  cleanup(() => cancelAnimationFrame(frame));
  const searchSelection = signal('');
  const providerSyncs: (() => void)[] = [];
  const registerProviderSync = (sync: () => void) => providerSyncs.push(sync);
  const syncPageProviders = () => {
    for (const sync of providerSyncs) sync();
  };
  const providerRegistry = createProviderRegistry(
    request,
    () =>
      windowVisible(lifecycle())
      && (activePage('search')
        || activePage('home')
        || activePage('discover')
        || activePage('calendar')
        || activePage('rankings')
        || activePage('history')
        || nav.routes().at(-1)?.name === 'settings'),
    syncPageProviders,
  );
  const pageProviderSelection = signal<Partial<Record<PageProviderKey, string>>>({});
  const pageCapability: Record<PageProviderKey, keyof ProviderCapabilities> = {
    home: 'browse',
    discover: 'browse',
    calendar: 'calendar',
    rankings: 'rankings',
  };
  const pageProviderChoices = (page: PageProviderKey) => {
    const capability = pageCapability[page];
    return providerRegistry
      .enabled()
      .filter(
        (provider) =>
          provider.capabilities[capability] && provider.routes.some((route) => route.enabled),
      );
  };
  const pageProvider = (page: PageProviderKey) => {
    const choices = pageProviderChoices(page);
    const selected = pageProviderSelection()[page];
    if (selected && choices.some((provider) => provider.provider_id === selected)) return selected;
    return choices[0]?.provider_id ?? 'hongguo';
  };
  const category = createCategory(
    request,
    () => activePage('discover'),
    () => pageProvider('discover'),
    registerProviderSync,
  );
  /** Home reads the same catalog feed as discovery, but owns its own selection state. */
  const homeCatalog = createCategory(
    request,
    () => activePage('home'),
    () => pageProvider('home'),
    registerProviderSync,
  );
  const calendar = createCalendar(
    request,
    () => activePage('calendar'),
    () => pageProvider('calendar'),
    registerProviderSync,
  );
  const rankings = createRankings(
    request,
    () => activePage('rankings'),
    () => pageProvider('rankings'),
    registerProviderSync,
  );
  const handleCalendarBack = () => activePage('calendar') && (calendarBack?.() ?? false);
  const handleSettingsBack = () =>
    nav.routes().at(-1)?.name === 'settings' && (settingsBack?.() ?? false);
  let searchSource: Section = 'home';
  let categorySource: { restore: () => void; key: string } | undefined;
  let searchReturn: (() => void) | undefined;
  const draft = signal('');
  const query = signal('');
  const search = createProviderSearch({
    request,
    query,
    providers: providerRegistry.providers,
    registryState: providerRegistry.state,
  });
  const changeProvider = async (change: ProviderPluginChange) => {
    const selectedBefore = search.scope();
    const targeted = change.provider_id;
    const previousName = targeted
      ? providerRegistry.descriptor(targeted)?.display_name ?? targeted
      : undefined;
    const result = await providerRegistry.change(change);
    if (
      selectedBefore !== 'all'
      && selectedBefore === result.provider_id
      && !result.provider?.provider.enabled
    ) {
      search.setScopeReset(result.provider?.provider.display_name ?? previousName);
    }
    pageProviderSelection.update((current) => {
      const next = { ...current };
      for (const page of Object.keys(next) as PageProviderKey[]) {
        const selected = next[page];
        if (
          selected
          && !pageProviderChoices(page).some((provider) => provider.provider_id === selected)
        ) {
          delete next[page];
        }
      }
      return next;
    });
    syncPageProviders();
    return result;
  };
  const results = {
    state: search.state,
    loading: search.loading,
    error: search.error,
    refetch: search.refetch,
  };
  const catalog = search.catalog;
  const resultsStale = search.stale;
  const loadMore = search.loadMore;
  let latestAccount: Account | undefined;
  const history = createLibraryState(request, () => latestAccount);
  const library = history.library;
  effect(() => {
    const on = windowVisible(lifecycle());
    untracked(() => history.setActive(on));
  });
  let accountRevision = 0;
  const account = resource(async ({ signal }) => {
    const revision = accountRevision;
    try {
      const next = await request<Account>('/api/v1/account', signal);
      if (revision !== accountRevision && latestAccount) return latestAccount;
      latestAccount = next;
      return next;
    } catch (cause) {
      if (revision !== accountRevision && latestAccount) return latestAccount;
      throw cause;
    }
  });
  const watchStatistics = createWatchStatisticsState(() => account());
  const publishAccount = (next: Account) => {
    accountRevision++;
    latestAccount = next;
    account.mutate(next);
  };
  const followOwned = () =>
    activePage('following')
    || nav.routes().at(-1)?.name === 'detail'
    || (target === 'mobile' && activePage('history') && mobileLibraryTab() === 'following');
  const follow = createFollowState(
    request,
    account,
    followOwned,
    () => followOwned() && windowVisible(lifecycle()),
  );
  const reservationDetailActive = signal(false);
  const reservationDetails = new Set<object>();
  const reservationsOwned = () =>
    activePage('reservations')
    || activePage('calendar')
    || (nav.routes().at(-1)?.name === 'detail' && reservationDetailActive())
    || (target === 'mobile' && activePage('history') && mobileLibraryTab() === 'reservations');
  const reservations = createReservationState(
    request,
    account,
    reservationsOwned,
    () => reservationsOwned() && windowVisible(lifecycle()),
  );
  const notificationsOwned = () => activePage('notifications');
  const notifications = createNotificationsState(
    request,
    account,
    notificationsOwned,
    () => notificationsOwned() && windowVisible(lifecycle()),
  );
  let accountTail = Promise.resolve();
  const cancelledAccountCommand = () => new CoreError('账号操作已取消。', 'CORE_CANCELLED', 499);
  const accountCommandResult = (
    command: AccountCommand,
    abort?: AbortSignal,
    allowReconciled = false,
  ): Promise<AccountCommandResult> => {
    const scope = {
      owner_id: latestAccount?.owner_id ?? library()?.owner_id ?? '',
      owner_epoch: latestAccount?.owner_epoch ?? '',
    };
    const admittedRevision = accountRevision;
    // Cancellation must reach the core while a login command is still awaiting its response.
    if (command.action === 'cancel') {
      return request<AccountCommandResult>('/api/v1/account/command', undefined, {
        ...scope,
        command,
      })
        .catch(async (cause) => {
          if (
            !(cause instanceof CoreError)
            || !['ACCOUNT_OWNER_CHANGED', 'ACCOUNT_ATTEMPT_EXPIRED'].includes(cause.code)
          ) {
            throw cause;
          }
          // Completion may have won cancellation; observe it instead of claiming rollback.
          return request<AccountCommandResult>('/api/v1/account/state');
        })
        .then((result) => {
          if (
            admittedRevision === accountRevision
            && result.account.owner_epoch === scope.owner_epoch
            && result.account.owner_id === (library()?.owner_id ?? '')
          ) {
            publishAccount(result.account);
          }
          return result;
        });
    }
    const run = async () => {
      if (abort?.aborted) throw cancelledAccountCommand();
      let result: AccountCommandResult | undefined;
      if (history.ownerBlocked()) {
        await history.transitionOwner(
          async () => {
            result = await request<AccountCommandResult>('/api/v1/account/state');
            if (result.account.owner_id !== (result.library.owner_id ?? '')) {
              throw new CoreError(
                '账号与观看记录不一致，请重新读取。',
                'ACCOUNT_OWNER_CHANGED',
                409,
              );
            }
            return result.library;
          },
          () => publishAccount(result!.account),
        );
      }
      if (abort?.aborted) throw cancelledAccountCommand();
      playerCommand?.('pause');
      playerCheckpoint?.();
      let failure: unknown;
      await history.transitionOwner(
        async () => {
          try {
            if (abort?.aborted) throw cancelledAccountCommand();
            result = await request<AccountCommandResult>('/api/v1/account/command', abort, {
              ...scope,
              command,
            });
            // An aborted response cannot authorize publication; reread the core instead.
            if (abort?.aborted) throw cancelledAccountCommand();
          } catch (cause) {
            failure = cause;
            result = await request<AccountCommandResult>('/api/v1/account/state');
          }
          if (result.account.owner_id !== (result.library.owner_id ?? '')) {
            throw new CoreError('账号与观看记录不一致，请重新读取。', 'ACCOUNT_OWNER_CHANGED', 409);
          }
          return result.library;
        },
        () => publishAccount(result!.account),
      );
      const uncertainDelivery = !(failure instanceof CoreError)
        || ['CORE_CANCELLED', 'CORE_RESPONSE_INVALID'].includes(failure.code);
      if (failure && (!allowReconciled || !uncertainDelivery)) throw failure;
      // The state endpoint never supplies a command receipt or reconstructed import counts.
      return failure ? { account: result!.account, library: result!.library } : result!;
    };
    const pending = accountTail.then(run);
    accountTail = pending.then(
      () => {},
      () => {},
    );
    return pending;
  };
  const accountCommand = (command: AccountCommand, abort?: AbortSignal): Promise<Account> =>
    accountCommandResult(command, abort).then((result) => result.account);
  const refreshAccountLibraryState = (shouldRun: () => boolean = () => true) => {
    const run = async () => {
      if (!shouldRun()) return;
      let result: AccountCommandResult;
      const recovering = history.ownerBlocked();
      const scope = latestAccount;
      const read = async (abort?: AbortSignal) => {
        if (!shouldRun()) throw cancelledAccountCommand();
        result = await request<AccountCommandResult>('/api/v1/account/state', abort);
        if (
          result.account.owner_id !== (result.library.owner_id ?? '')
          || (!recovering
            && scope
            && (result.account.owner_id !== scope.owner_id
              || result.account.owner_epoch !== scope.owner_epoch))
        ) {
          throw new CoreError('账号与观看记录不一致，请重新读取。', 'ACCOUNT_OWNER_CHANGED', 409);
        }
        return result.library;
      };
      const publish = () => publishAccount(result.account);
      if (recovering) await history.transitionOwner(read, publish);
      else await history.observe(read, publish, shouldRun);
    };
    const pending = accountTail.then(run);
    accountTail = pending.then(
      () => {},
      () => {},
    );
    return pending;
  };
  const entries = () =>
    (library()?.entries ?? [])
      .filter((entry) => entry.last_played_at)
      .slice()
      .sort((a, b) => b.last_played_at! - a.last_played_at!);
  const resumeEntry = (drama: Drama) =>
    library()?.entries.find(
      (entry) => dramaIdentity(entry.drama) === dramaIdentity(drama),
    );
  const navigate = (next: Section, returnToMine?: () => void) => {
    cancelWatch();
    personalReturn =
      target === 'tv' && ['history', 'following', 'reservations', 'notifications'].includes(next)
        ? returnToMine
        : undefined;
    suggestions.dismiss();
    batch(() => {
      if (nav.routes().length > 1) nav.popToRoot();
      section.set(next);
    });
    sources.clear();
    if (next === 'history') library.refetch();
  };
  const discovery = resource(
    () => (activePage('search') && !query() ? 'public' : undefined),
    (_, { signal }) => request<SearchDiscovery>('/api/v1/search/discovery', signal),
  );
  const discoveryData = () => discovery();
  const recent = createRecentSearches(request, () => activePage('search') && !query());
  const suggestionProvider = () => {
    const available = providerRegistry.searchable();
    if (!available.length) return undefined;
    const selected = available.length === 1
      ? available[0]
      : search.scope() === 'all'
      ? undefined
      : available.find((provider) => provider.provider_id === search.scope());
    if (!selected?.capabilities.suggestions) return undefined;
    return selected.provider_id === 'hongguo' ? undefined : selected.provider_id;
  };
  const suggestions = createSearchSuggestions(
    request,
    draft,
    () =>
      targetPolicy.suggestionsActive({
        route: () => nav.routes().at(-1),
        section,
        lifecycle: () => lifecycle(),
      })
      && (providerRegistry.searchable().length <= 1 || search.scope() !== 'all')
      && (() => {
        const available = providerRegistry.searchable();
        if (!available.length) return false;
        const selected = available.length === 1
          ? available[0]
          : available.find((provider) => provider.provider_id === search.scope());
        return !!selected?.capabilities.suggestions;
      })(),
    suggestionProvider,
  );
  const searchFailure = signal<{ raw: string; message: LocalizedText | undefined } | undefined>(
    undefined,
  );
  const searchError = () => {
    const failure = searchFailure();
    return failure?.raw === draft() ? resolveText(failure.message) : '';
  };
  const warning = history.warning;
  const restoreFocus = () => {
    const owned = focusIntent;
    pendingPrimary = undefined;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (owned !== focusIntent || !windowFocused(lifecycle())) return;
        const source = sources.get(nav.routes().length);
        if (source) source();
        else if (nav.routes().length === 1) {
          pendingPrimary = { name: section(), intent: owned, epoch: account()?.owner_epoch };
          primary.get(section())?.focus();
        }
      });
    });
  };
  const backContext = (): BackContext => ({
    routes: () => nav.routes(),
    section: () => section(),
    searchSource: () => searchSource,
    searchReturn: () => searchReturn,
    searchFromCategory: () => section() === 'search' && searchSource === 'discover',
    personalReturn: () => personalReturn,
    libraryKind: () => libraryKind(),
  });
  return {
    target,
    libraryManaging: () => libraryManaging(),
    setLibraryManaging(open: boolean) {
      libraryManaging.set(open);
    },
    mobileLibraryTab: () => (target === 'mobile' ? mobileLibraryTab() : libraryKind()),
    setMobileLibraryTab(tab: 'history' | 'favorites' | 'following' | 'reservations') {
      mobileLibraryTab.set(tab);
      if (tab === 'history' || tab === 'favorites') libraryKind.set(tab);
    },
    openStats() {
      cancelWatch();
      suggestions.dismiss();
      nav.push({ name: 'stats' });
    },
    historyManagement: history.management,
    favoritesManagement: history.favoritesManagement,
    favoriteOperation: history.favoriteOperation,
    follow,
    reservations,
    notifications,
    reservationDetailActive(owner: object, value: boolean) {
      if (value) reservationDetails.add(owner);
      else reservationDetails.delete(owner);
      const active = reservationDetails.size > 0;
      untracked(() => reservationDetailActive.set(active));
    },
    retryFavorite: history.retryFavorite,
    hostFocus: () => hostFocus(),
    hostOwnsFocus: !!subscribeFocus,
    nav,
    settings,
    playbackDiagnostics,
    section: () => section(),
    exitConfirmation: () => exitConfirmation(),
    setExitConfirmation(open: boolean) {
      exitConfirmation.set(open);
    },
    libraryKind: () => libraryKind(),
    setLibraryKind(kind: 'history' | 'favorites') {
      libraryKind.set(kind);
    },
    openLibrary(kind: 'history' | 'favorites', returnToMine?: () => void) {
      libraryKind.set(kind);
      if (kind === 'history' || kind === 'favorites') mobileLibraryTab.set(kind);
      navigate('history', returnToMine);
    },
    activePage,
    playing,
    request,
    navigate,
    handleCalendarBack,
    back() {
      cancelWatch();
      if (handleSettingsBack()) return;
      const preflight = resolveBackPreflight({
        calendarBack: handleCalendarBack,
        playing,
        playerBack,
        navDepth: () => nav.routes().length,
      });
      if (preflight.kind === 'handled') return;
      if (preflight.kind === 'player') {
        preflight.run();
        return;
      }
      if (preflight.kind === 'pop') {
        nav.pop();
        return;
      }
      const decision = targetPolicy.decideBack(backContext());
      if (decision.kind === 'confirm-exit') {
        exitConfirmation.set(true);
        return;
      }
      navigate(decision.destination);
      if (decision.restore) sources.set(1, decision.restore);
      restoreFocus();
    },
    /** Names what `back()` returns to, so one back entry can serve every route. */
    backLabel() {
      return targetPolicy.backLabel(backContext());
    },
    registerPlayerCheckpoint(handler: () => void) {
      playerCheckpoint = handler;
      return () => {
        if (playerCheckpoint === handler) playerCheckpoint = undefined;
      };
    },
    async shutdown() {
      follow.dispose();
      reservations.dispose();
      notifications.dispose();
      const finish = history.beginShutdown(() => playerCheckpoint?.());
      try {
        await recent.drain();
        await history.drain();
        await settings.flush();
        await playbackDiagnostics.flush();
      } finally {
        finish();
      }
    },
    async prepareUpdate() {
      playerCommand?.('pause');
      playerCheckpoint?.();
      await history.drain();
      // Retry inside the same queue; an update cannot bypass uncommitted progress.
      await history.retryFailed();
      await recent.drain();
      await history.drain();
      history.assertSaved();
    },
    registerPlayerBack(handler: () => void) {
      playerBack = handler;
      return () => {
        if (playerBack === handler) playerBack = undefined;
      };
    },
    /** The mounted calendar owns local dismissal; stale cleanup cannot remove its replacement. */
    registerCalendarBack(handler: () => boolean) {
      calendarBack = handler;
      return () => {
        if (calendarBack === handler) calendarBack = undefined;
      };
    },
    /** A settings subpage consumes system back before the settings route itself pops. */
    registerSettingsBack(handler: () => boolean) {
      settingsBack = handler;
      return () => {
        if (settingsBack === handler) settingsBack = undefined;
      };
    },
    registerPlayerCommand(handler: (command: PlaybackCommand) => void) {
      playerCommand = handler;
      return () => {
        if (playerCommand === handler) playerCommand = undefined;
      };
    },
    searchSelection: () => searchSelection(),
    selectSearchResult(drama: Drama) {
      searchSelection.set(dramaIdentity(drama));
    },
    category,
    homeCatalog,
    calendar,
    rankings,
    searchFromCategory: () => section() === 'search' && searchSource === 'discover',
    categorySource(restore: () => void) {
      categorySource = { restore, key: category.key() };
    },
    openSearch() {
      if (section() !== 'search') {
        searchSource = section();
        searchReturn = section() === 'discover' && categorySource?.key === category.key()
          ? categorySource.restore
          : undefined;
      }
      navigate('search');
      searchInput?.focus();
    },
    discovery,
    discoveryData,
    recent,
    suggestions,
    searchError,
    providers: providerRegistry.providers,
    providerState: providerRegistry.state,
    providerError: providerRegistry.error,
    reloadProviders: providerRegistry.reload,
    providerInfo: providerRegistry.info,
    loadProviderInfo: providerRegistry.loadInfo,
    changeProvider,
    providerActionState: providerRegistry.actionState,
    providerActionError: providerRegistry.actionError,
    providerName(providerId?: string) {
      const id = providerId ?? 'hongguo';
      return providerRegistry.descriptor(id)?.display_name ?? (id === 'hongguo' ? '红果' : id);
    },
    providerAvailable(providerId?: string) {
      if (providerRegistry.state() !== 'ready') return true;
      const provider = providerRegistry.descriptor(providerId ?? 'hongguo');
      return (
        !!provider?.enabled
        && provider.capabilities.detail
        && provider.routes.some((route) => route.enabled)
      );
    },
    providerSupports(providerId: string | undefined, capability: keyof ProviderCapabilities) {
      if (providerRegistry.state() !== 'ready') return true;
      return providerRegistry.supports(providerId ?? 'hongguo', capability);
    },
    searchScope: search.scope,
    searchScopeNotice: search.scopeNotice,
    setSearchScope: search.setScope,
    searchProviderOptions: search.providerOptions,
    searchGrouped: search.grouped,
    searchGroups: search.groups,
    pageProvider,
    pageProviderOptions(page: PageProviderKey) {
      return pageProviderChoices(page).map((provider) => ({
        value: provider.provider_id,
        title: provider.display_name,
      }));
    },
    setPageProvider(page: PageProviderKey, providerId: string) {
      if (!pageProviderChoices(page).some((provider) => provider.provider_id === providerId)) {
        return;
      }
      pageProviderSelection.update((current) =>
        current[page] === providerId ? current : { ...current, [page]: providerId }
      );
      syncPageProviders();
    },
    allSearchProvidersFailed: search.allFailed,
    retrySearchGroup: search.retryGroup,
    loadSearchGroup: search.loadGroupPage,
    clearQuery() {
      suggestions.dismiss();
      query.set('');
      draft.set('');
      searchSelection.set('');
      searchInput?.focus();
    },
    searchInputRef(ref: InputRef) {
      searchInput = ref;
    },
    focusSearchInput() {
      searchInput?.focus();
    },
    catalog,
    loadMore,
    loadingMore: search.loadingMore,
    moreError: search.moreError,
    entries,
    focusPrimary() {
      primary.get(section())?.focus();
    },
    primaryRef(name: Section | 'settings', ref: ViewRef) {
      primary.set(name, ref);
    },
    primaryReady(name: Section) {
      const plan = pendingPrimary;
      if (!plan || plan.name !== name) return;
      pendingPrimary = undefined;
      if (
        plan.intent === focusIntent
        && plan.epoch === account()?.owner_epoch
        && activePage(name)
        // Focus restoration is foreground-only; it must never steal focus while inactive.
        && lifecycle() === 'active'
      ) {
        primary.get(name)?.focus();
      }
    },
    noteFocusIntent() {
      focusIntent++;
    },
    focusGuard() {
      const owned = focusIntent;
      return () => owned === focusIntent;
    },
    restoreFocus,
    rememberSource(restore: () => void) {
      sources.set(nav.routes().length, restore);
    },
    play(drama: Drama, episode: Episode, origin?: ViewRef) {
      cancelWatch();
      if (origin) sources.set(nav.routes().length, () => origin.focus());
      nav.push({ name: 'player', drama, episode });
    },
    updateDialogOpen: () => updateDialogOpen(),
    openUpdateDialog(restore?: () => void) {
      updateDialogRestore = restore;
      updateDialogOpen.set(true);
    },
    closeUpdateDialog() {
      if (!updateDialogOpen()) return;
      updateDialogOpen.set(false);
      const restore = updateDialogRestore;
      updateDialogRestore = undefined;
      restore?.();
    },
    // TV only: the startup auto-check pops once per session when an actionable update appears.
    promptUpdateDialog() {
      if (updateAutoPrompted || updateDialogOpen()) return;
      updateAutoPrompted = true;
      updateDialogRestore = undefined;
      updateDialogOpen.set(true);
    },
    // The account page's entry is target policy: TV opens in place, desktop routes to settings.
    openUpdatesEntry(restore?: () => void) {
      if (targetPolicy.updatePresentation === 'dialog') {
        updateDialogRestore = restore;
        updateDialogOpen.set(true);
      } else {
        if (restore) sources.set(nav.routes().length, restore);
        // Desktop has no update dialog: its sidebar row and account entry land on About,
        // where the version, the release-note preference and the update action live.
        nav.push({ name: 'settings', panel: 'about' });
      }
    },
    accountPage(restore?: () => void, options?: { openLogin: boolean }) {
      account.refetch();
      if (restore) sources.set(nav.routes().length, restore);
      nav.push({ name: 'account', openLogin: options?.openLogin });
    },
    settingsPage(restore?: () => void) {
      sources.set(nav.routes().length, restore ?? (() => primary.get('settings')?.focus()));
      nav.push({ name: 'settings' });
    },
    draft: () => draft(),
    setSearchDraft(value: string) {
      draft.set(value);
    },
    query: () => query(),
    results,
    resultsStale,
    library,
    account,
    watchStatistics,
    accountCommand,
    async importGuestHistory(): Promise<GuestHistoryImportResult | undefined> {
      const result = await accountCommandResult(
        { action: 'import_guest_history' },
        undefined,
        true,
      );
      return result.import_history;
    },
    refreshAccountLibraryState,
    /** Read-only observation after core sync; does not run cloud work. */
    async refreshLibraryState() {
      await library.refetch();
      await account.refetch();
    },
    favorites: () =>
      (library()?.favorites ?? []).slice().sort((a, b) => b.favorite_at - a.favorite_at),
    isFavorite: (drama: Drama) =>
      library()?.favorites.some((entry) => dramaIdentity(entry.drama) === dramaIdentity(drama))
        ?? false,
    setFavorite(drama: Drama, value: boolean) {
      return history.favorite({
        action: 'favorite',
        owner_id: library()?.owner_id ?? '',
        drama: libraryDrama(drama),
        value,
      });
    },
    warning,
    submit() {
      if (suggestions.composing()) return false;
      const { query: q, error } = validateSearchInput(draft());
      searchFailure.set({ raw: draft(), message: error });
      if (!q) {
        if (error) {
          suggestions.dismiss();
          searchInput?.focus();
        }
        return false;
      }
      batch(() => {
        if (section() !== 'search') {
          searchSource = section();
          searchReturn = section() === 'discover' && categorySource?.key === category.key()
            ? categorySource.restore
            : undefined;
        }
        navigate('search');
        searchSelection.set('');
        if (q === query()) results.refetch();
        else query.set(q);
      });
      void recent.add(q);
      return true;
    },
    open(drama: Drama, origin?: () => void) {
      cancelWatch();
      suggestions.dismiss();
      if (origin) sources.set(nav.routes().length, origin);
      nav.push({ name: 'detail', drama });
    },
    /** Resolves what to play and opens the player directly, falling back to detail for recovery. */
    async watch(drama: Drama, origin?: () => void) {
      cancelWatch();
      suggestions.dismiss();
      if (origin) sources.set(nav.routes().length, origin);
      const revision = watchRevision;
      const depth = nav.routes().length;
      const route = nav.routes().at(-1);
      const controller = new AbortController();
      watchAbort = controller;
      let target;
      try {
        target = await resolveResumeTarget(
          request,
          drama,
          resumeEntry(drama),
          controller.signal,
        );
      } catch (failure) {
        if (controller.signal.aborted || revision !== watchRevision) return;
        target = { kind: 'detail' } as const;
      } finally {
        if (watchAbort === controller) watchAbort = undefined;
      }
      if (
        revision !== watchRevision
        || controller.signal.aborted
        || nav.routes().length !== depth
        || nav.routes().at(-1) !== route
      ) {
        return;
      }
      if (target.kind === 'player') {
        nav.push({ name: 'player', drama: target.drama, episode: target.episode });
      } else {
        nav.push({ name: 'detail', drama });
      }
    },
    openActor(actorId: string, title: string, origin?: () => void, providerId = 'hongguo') {
      cancelWatch();
      suggestions.dismiss();
      if (origin) sources.set(nav.routes().length, origin);
      nav.push({ name: 'actor', providerId, actorId, title });
    },
    resume: resumeEntry,
    save(drama: Drama, episode: Episode, position: number, duration: number, completed = false) {
      const owner = library()?.owner_id ?? '';
      const change: HistoryChange = {
        action: 'progress',
        owner_id: owner,
        drama: libraryDrama(drama),
        episode: episode.index,
        video_id: episode.video_id,
        position,
        duration,
        completed,
      };
      return history.save(change);
    },
  };
}
export type Store = ReturnType<typeof createStore>;
