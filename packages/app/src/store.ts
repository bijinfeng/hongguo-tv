import { batch, cleanup, effect, lifecycle, resource, signal, untracked } from 'nsh';
import type { ProductTarget } from './shared/product-target';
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
import { windowVisible } from './window-visibility';
import { type BackContext, resolveBackPreflight, type TargetPolicy } from './navigation-policy';

// Native focus adapters report stable public IDs; undefined is a newer user navigation intent.
export type FocusSource = (receive: (id: string | undefined) => void) => () => void;

/** Opaque return intent; only the mounted target owner can resolve it to a host action. */
export type NavigationSource = { readonly navigationSource: true };

/** Semantic requests only: host refs, overlays and deferred focus belong to the target owner. */
export type NavigationPresentationPort = {
  focusSearchInput: () => void;
  blurSearchInput: () => void;
  focusPrimary: () => void;
  focusSettings: () => void;
  restoreFocus: () => void;
  rememberSource: (restore: () => void) => void;
  captureSource: (restore: () => void) => NavigationSource;
  restoreSource: (source: NavigationSource) => void;
  clearSources: () => void;
  confirmExit: () => void;
  openUpdatesEntry: (restore?: () => void) => void;
  openLibrary: (kind: 'history' | 'favorites') => void;
};

export type StoreOptions = {
  /** Identity is metadata for provider/update contracts, never a presentation dispatch key. */
  target: ProductTarget;
  policy: TargetPolicy;
  defaultAutoUpdate: boolean;
  subscribePlayerCommands?: PlaybackCommandSource;
  presentation: NavigationPresentationPort;
  /** Additional mounted collection consumers, independent of how their target presents them. */
  collectionActive?: (collection: 'following' | 'reservations') => boolean;
};

/** Host inputs accepted by target-owned store factories. */
export type TargetStoreOptions = {
  subscribePlayerCommands?: PlaybackCommandSource;
  subscribeFocus?: FocusSource;
};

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
  | { name: 'account-login' }
  | { name: 'settings'; panel?: SettingsPanel }
  | { name: 'stats' };

/** One business/session owner; production and tests enter through an explicit target factory. */
export function createStore(options: StoreOptions) {
  const request = captureRequest();
  const nav = createNavStack<Route>([{ name: 'browse' }]);
  const targetPolicy = options.policy;
  const presentation = options.presentation;
  // The host owns the reporter, so turning the switch on asks it first and keeps its refusal.
  const settings = createSettings({
    applyDiagnosticsConsent: setDiagnosticsConsent,
    defaultAutoUpdate: options.defaultAutoUpdate,
  });
  const playbackDiagnostics = createPlaybackDiagnostics();
  const section = signal<Section>('home');
  const libraryKind = signal<'history' | 'favorites'>('history');
  const activePage = (name: Section) =>
    nav.routes().at(-1)?.name === 'browse' && section() === name;
  const playing = () => nav.routes().at(-1)?.name === 'player';
  let watchRevision = 0;
  let watchAbort: AbortController | undefined;
  const cancelWatch = () => {
    watchRevision++;
    watchAbort?.abort();
    watchAbort = undefined;
  };
  cleanup(cancelWatch);
  // Root personal pages share a route depth; detail-card sources must not replace Mine's origin.
  let personalReturn: NavigationSource | undefined;
  let focusIntent = 0;
  let playerCheckpoint: (() => void) | undefined;
  let playerPause: (() => void) | undefined;
  let playerBack: (() => void) | undefined;
  let calendarBack: (() => boolean) | undefined;
  let settingsBack: (() => boolean) | undefined;
  let accountBack: (() => boolean) | undefined;
  const accountLoginBack = new Map<Route, () => void>();
  let loginReturn: { origin: Route; destination: Route } | undefined;
  effect(() => {
    const retained = nav.routes();
    for (const route of accountLoginBack.keys()) {
      if (!retained.includes(route)) accountLoginBack.delete(route);
    }
    if (loginReturn && !retained.includes(loginReturn.destination)) loginReturn = undefined;
  });
  cleanup(() => {
    accountLoginBack.clear();
    loginReturn = undefined;
  });
  let playerCommand: ((command: PlaybackCommand) => void) | undefined;
  // Listen for the app lifetime so a command on a browse page cannot queue for a future player.
  if (options.subscribePlayerCommands) {
    cleanup(
      options.subscribePlayerCommands((command) => {
        if (playing() && isPlaybackCommand(command)) playerCommand?.(command);
      }),
    );
  }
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
  const handleAccountBack = () =>
    nav.routes().at(-1)?.name === 'account' && (accountBack?.() ?? false);
  const handleAccountLoginBack = () => {
    const route = nav.routes().at(-1);
    if (route?.name === 'account-login') accountLoginBack.get(route)?.();
  };
  let searchSource: Section = 'home';
  let categorySource: { source: NavigationSource; key: string } | undefined;
  let searchReturn: NavigationSource | undefined;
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
    || (activePage('history') && !!options.collectionActive?.('following'));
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
    || (activePage('history') && !!options.collectionActive?.('reservations'));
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
      playerPause?.();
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
    personalReturn = returnToMine ? presentation.captureSource(returnToMine) : undefined;
    suggestions.dismiss();
    batch(() => {
      if (nav.routes().length > 1) nav.popToRoot();
      section.set(next);
    });
    presentation.clearSources();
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
  const restoreFocus = presentation.restoreFocus;
  const backContext = (): BackContext => ({
    routes: () => nav.routes(),
    section: () => section(),
    searchSource: () => searchSource,
    searchReturn: () => searchReturn,
    searchFromCategory: () => section() === 'search' && searchSource === 'discover',
    personalReturn: () => personalReturn,
    libraryKind: () => libraryKind(),
  });
  const accountLoginPage = (restore?: () => void) => {
    const origin = nav.routes().at(-1);
    if (!origin || loginReturn?.destination === origin) return;
    cancelWatch();
    suggestions.dismiss();
    if (restore) presentation.rememberSource(restore);
    nav.push(targetPolicy.loginDestination());
    loginReturn = { origin, destination: nav.routes().at(-1)! };
  };
  return {
    target: options.target,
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
    nav,
    settings,
    playbackDiagnostics,
    section: () => section(),
    libraryKind: () => libraryKind(),
    setLibraryKind(kind: 'history' | 'favorites') {
      libraryKind.set(kind);
    },
    openLibrary(kind: 'history' | 'favorites', returnToMine?: () => void) {
      libraryKind.set(kind);
      presentation.openLibrary(kind);
      navigate('history', returnToMine);
    },
    activePage,
    playing,
    request,
    navigate,
    handleCalendarBack,
    handleAccountBack,
    handleAccountLoginBack,
    back() {
      cancelWatch();
      if (handleSettingsBack() || handleAccountBack()) return;
      handleAccountLoginBack();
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
        presentation.confirmExit();
        return;
      }
      navigate(decision.destination);
      if (decision.restore) presentation.restoreSource(decision.restore);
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
    registerPlayerPause(handler: () => void) {
      playerPause = handler;
      return () => {
        if (playerPause === handler) playerPause = undefined;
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
      playerPause?.();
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
    registerAccountBack(handler: () => boolean) {
      accountBack = handler;
      return () => {
        if (accountBack === handler) accountBack = undefined;
      };
    },
    /** Notify the owning route before Back pops it; success completion bypasses cancellation. */
    registerAccountLoginBack(handler: () => void, owner = nav.routes().at(-1)) {
      if (!owner) return () => {};
      accountLoginBack.set(owner, handler);
      return () => {
        if (accountLoginBack.get(owner) === handler) accountLoginBack.delete(owner);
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
      categorySource = { source: presentation.captureSource(restore), key: category.key() };
    },
    openSearch() {
      if (section() !== 'search') {
        searchSource = section();
        searchReturn = section() === 'discover' && categorySource?.key === category.key()
          ? categorySource.source
          : undefined;
      }
      navigate('search');
      presentation.focusSearchInput();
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
      presentation.focusSearchInput();
    },
    focusSearchInput: presentation.focusSearchInput,
    blurSearchInput: presentation.blurSearchInput,
    catalog,
    loadMore,
    loadingMore: search.loadingMore,
    moreError: search.moreError,
    entries,
    focusPrimary: presentation.focusPrimary,
    noteFocusIntent() {
      focusIntent++;
    },
    focusGuard() {
      const owned = focusIntent;
      return () => owned === focusIntent;
    },
    restoreFocus,
    rememberSource: presentation.rememberSource,
    play(drama: Drama, episode: Episode, origin?: () => void) {
      cancelWatch();
      if (origin) presentation.rememberSource(origin);
      nav.push({ name: 'player', drama, episode });
    },
    openUpdatesEntry: presentation.openUpdatesEntry,
    accountPage(restore?: () => void, options?: { openLogin: boolean }) {
      if (options?.openLogin) {
        accountLoginPage(restore);
        return;
      }
      if (restore) presentation.rememberSource(restore);
      nav.push({ name: 'account' });
    },
    accountLoginPage,
    /** Login success returns only its admitted route instance to its retained origin. */
    completeAccountLogin() {
      const plan = loginReturn;
      const routes = nav.routes();
      if (!plan || routes.at(-1) !== plan.destination) return;
      loginReturn = undefined;
      const origin = routes.indexOf(plan.origin);
      if (origin < 0) return;
      nav.setRoutes(routes.slice(0, origin + 1));
    },
    settingsPage(restore?: () => void, panel?: SettingsPanel) {
      presentation.rememberSource(restore ?? presentation.focusSettings);
      nav.push({ name: 'settings', panel });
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
    async importGuestHistory(abort?: AbortSignal): Promise<GuestHistoryImportResult | undefined> {
      const result = await accountCommandResult(
        { action: 'import_guest_history' },
        abort,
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
          presentation.focusSearchInput();
        }
        return false;
      }
      batch(() => {
        if (section() !== 'search') {
          searchSource = section();
          searchReturn = section() === 'discover' && categorySource?.key === category.key()
            ? categorySource.source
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
      if (origin) presentation.rememberSource(origin);
      nav.push({ name: 'detail', drama });
    },
    /** Resolves what to play and opens the player directly, falling back to detail for recovery. */
    async watch(drama: Drama, origin?: () => void) {
      cancelWatch();
      suggestions.dismiss();
      if (origin) presentation.rememberSource(origin);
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
      if (origin) presentation.rememberSource(origin);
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
