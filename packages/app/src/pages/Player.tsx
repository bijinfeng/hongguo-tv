import { t } from 'nsh/i18n';
import {
  cleanup,
  colorScheme,
  effect,
  type JSX,
  keymap,
  lifecycle,
  Scroll,
  signal,
  token,
  untracked,
  type VideoRef,
  View,
  type ViewRef,
  windowSize,
} from 'nsh';
import type { PlayerWindow } from '../shared/player-window';
import { Icon } from 'nsh-icon';
import { CoreError, type Drama, type Episode, play } from '../../../core-client/src/index';
import { type Store } from '../store';
import {
  playbackActivity,
  playbackForeground,
  playbackSuccessor,
  retainBackgroundPlayback,
} from '../playback';
import {
  dramaIdentity,
  episodeIdentity as contentEpisodeIdentity,
  providerId,
} from '../content-identity';
import { createPersonalRowFocus } from '../business-row';
import { type LocalizedText, resolveText, text } from '../i18n';
import { windowFocused } from '../window-visibility';
import { createPlayerStatistics } from './player/statistics';
import {
  playbackDiagnosticErrorCode,
  playbackDiagnosticFailureMessage,
  playbackDiagnosticRows,
  type PlaybackDiagnosticSession,
} from '../playback-diagnostics';
import { PlaybackDiagnosticsReadout, PlaybackDiagnosticsRule } from '../playback-diagnostics-view';
import { subscribePlaybackTelemetry } from './player/playback-telemetry';
import { actorName, dramaTitle } from '../content-labels';
import { createMediaLease } from './player/media-session';
import { watchContentType } from '../watch-statistics';
import { playbackTime as timeLabel } from '../format';
import { createSeasons, isFinalEpisode } from '../seasons';
import { defaultPreferences, PLAYBACK_RATES, type PlaybackRate } from '../settings';
import { createSeasonDetail, seasonEpisode } from '../season-detail';
import { ThemeScope } from 'nsh-longbridge';
import {
  BackButton,
  border,
  cinemaBackdropFilter,
  CinemaButton,
  CinemaChips,
  CinemaControls,
  CinemaMenu,
  CinemaSettingRow,
  CinemaSlider,
  CinemaStage,
  CinemaStageAction,
  CinemaText,
  controlMetrics,
  EpisodePanel,
  Notice,
  radius,
  safeFrameInsets,
  space,
  UiText,
  useErrorToast,
} from '../../../ui/src/index';
import { SeasonEpisodes, type SeasonEpisodesProps } from './player/SeasonEpisodes';
import { PlayerActions } from './player/PlayerActions';
import { PlayerEpisodeRail, type PlayerEpisodeRailProps } from './player/PlayerEpisodeRail';
import { PlayerVolume } from './player/PlayerVolume';
import {
  fullScreenPictureHeight,
  pictureEdgeMask,
  playerEpisodeColumns,
  playerEpisodeLabelWidth,
  playerGutter,
  playerRailWidth,
  type PlayerViewLayout,
  stackedPictureHeight,
  stackedPlayer,
  theatrePictureHeight,
} from './player/layout';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  List,
  Maximize,
  Minimize,
  Pause,
  Play,
  Settings,
  SkipForward,
  X,
} from 'nsh-icon-lucide';
import {
  failureMarkSide,
  MediaView,
  overlayMeasure,
  type Representation,
  videoErrorCodes,
} from './player/media';

type TvLayer = 'hidden' | 'controls' | 'seek-preview' | 'episode-panel';

/**
 * TV bottom controls rest as square icon buttons; the remote-selected control opens its label so
 * the action stays named without widening the whole row.
 */
function TvControlButton(props: {
  label: string;
  icon?: string;
  endIcon?: string;
  disabled?: boolean;
  testID?: string;
  onPress: () => void;
  buttonRef?: (ref: ViewRef) => void;
}) {
  const focused = signal(false);
  return (
    <CinemaButton
      label={props.label}
      icon={props.icon}
      endIcon={props.endIcon}
      disabled={props.disabled}
      testID={props.testID}
      buttonRef={props.buttonRef}
      iconOnly={!focused()}
      style={focused() ? undefined : { width: controlMetrics().height, paddingHorizontal: 0 }}
      onFocus={() => focused.set(true)}
      onBlur={() => focused.set(false)}
      onPress={props.onPress}
    />
  );
}

/**
 * The read-only live summary floating over the picture: a translucent, blurred HUD that leaves
 * the playing media visible behind it instead of taking over a whole sheet.
 */
function PlayerDiagnosticsOverlay(props: {
  rows: () => ReturnType<typeof playbackDiagnosticRows>;
  region: boolean;
  metrics: { top: number; left: number; width: number; maxHeight: number };
  onClose: () => void;
  closeRef?: (ref: ViewRef) => void;
}) {
  return (
    <ThemeScope
      appearance='dark'
      testID='player-diagnostics-overlay'
      class='bg-cinema/70 overflow-hidden'
      style={{
        position: 'absolute',
        top: props.metrics.top,
        left: props.metrics.left,
        width: props.metrics.width,
        maxHeight: props.metrics.maxHeight,
        borderRadius: radius('lg'),
        borderWidth: border,
        borderColor: token('cinema-active'),
        backdropFilter: cinemaBackdropFilter,
        zIndex: 20,
      }}
    >
      <View
        class='flex-row items-center justify-between'
        style={{
          paddingLeft: space('sm'),
          paddingRight: space('xxs'),
          paddingVertical: space('xxs'),
          gap: space('sm'),
        }}
      >
        <CinemaText
          testID='player-diagnostics-title'
          variant='stage-info'
          headingLevel={2}
          lines={1}
        >
          {t('player.diagnostics.title')}
        </CinemaText>
        <CinemaButton
          testID='player-diagnostics-close'
          label={t('player.diagnostics.close')}
          icon={X}
          iconOnly
          quiet
          buttonRef={props.closeRef}
          onPress={props.onClose}
        />
      </View>
      <PlaybackDiagnosticsRule cinema />
      <Scroll
        testID='player-diagnostics-panel'
        class='shrink min-h-0'
        contentStyle={{ padding: space('sm'), gap: space('sm') }}
        focusable={props.region}
        role={props.region ? 'region' : undefined}
        accessibilityLabel={props.region ? t('player.diagnostics.title') : undefined}
      >
        <If
          when={props.rows().length > 0}
          else={
            <UiText role='meta' tone='cinema'>
              {t('player.diagnostics.empty')}
            </UiText>
          }
        >
          <PlaybackDiagnosticsReadout
            rows={props.rows}
            idPrefix='player-diagnostic'
            valueIdPrefix='player-diagnostic-value'
            cinema
            compact
          />
        </If>
      </Scroll>
    </ThemeScope>
  );
}

export function Player(props: {
  drama: Drama;
  episode: Episode;
  store: Store;
  active?: boolean;
  /** The target-owned frame, controls and input policies. */
  layout: PlayerViewLayout;
  window?: PlayerWindow;
  backgroundPlaybackAvailable?: boolean;
  backgroundContinuation?: boolean;
  mediaRenderer?: (props: import('./player/media').MediaViewProps) => JSX.Element;
  episodeRailRenderer?: (props: PlayerEpisodeRailProps) => JSX.Element;
  seasonEpisodesRenderer?: (props: SeasonEpisodesProps) => JSX.Element;
}) {
  const tv = props.layout.bounded;
  const MediaRenderer = props.mediaRenderer ?? MediaView;
  const active = () => props.active !== false;
  const dark = () => colorScheme() === 'dark';
  const seasons = createSeasons(
    props.store.request,
    () => props.drama,
    active,
    () => props.store.providerSupports(props.drama.provider_id, 'seasons') === true,
  );
  const seasonDetail = createSeasonDetail(props.store.request, seasons, active);
  let disposed = false;
  let successorRevision = 0;
  const cancelSuccessor = () => {
    successorRevision++;
    seasons.cancelNext();
  };
  const media = signal<Representation | undefined>(undefined);
  /** The loaded picture's natural aspect (width ÷ height), once the host reported it. */
  const pictureAspect = signal<number | undefined>(undefined);
  const preparing = signal(true);
  const loaded = signal(false);
  const advancing = signal(false);
  const activity = playbackActivity();
  let activityTimer: ReturnType<typeof setTimeout> | undefined;
  const resetActivity = () => {
    if (activityTimer !== undefined) clearTimeout(activityTimer);
    activityTimer = undefined;
    activity.reset();
    advancing.set(false);
  };
  const paused = signal(false);
  const completed = signal(false);
  const position = signal(0);
  const duration = signal(0);
  const errorState = signal<LocalizedText | undefined>(undefined);
  const error = () => resolveText(errorState());
  const toastErrors = useErrorToast(() => (active() ? error() : undefined));
  useErrorToast(() => (active() && completed() ? seasons.nextError() : undefined));
  const buffering = signal(false);
  const quality = signal(
    props.store.settings.defaultQuality() === 'auto' ? '' : props.store.settings.defaultQuality(),
  );
  const qualities = signal<string[]>([]);
  const volume = signal(
    props.store.settings.rememberVolume()
      ? props.store.settings.volume()
      : defaultPreferences.volume,
  );
  const rate = signal(props.store.settings.defaultRate());
  const seekStep = () => props.store.settings.seekStep();
  const panel = signal(false);
  const more = signal(false);
  const diagnosticsOpen = signal(false);
  const railOpen = signal(true);
  const menuOpen = signal(false);
  const layer = signal<TvLayer>('controls');
  const preview = signal<number | undefined>(undefined);
  const keyboardEngaged = signal(false);
  const controlsHovered = signal(false);
  const interaction = signal(0);
  const window = props.window;
  const fullScreen = () => window?.fullScreen() ?? false;
  const quietWatching = () => props.layout.quietWatching && props.store.settings.quietWatching();
  const panelCinema = () => props.layout.forceCinema || dark();
  const playerWidth = () =>
    windowSize().width - (tv || fullScreen() || quietWatching() ? 0 : props.layout.sidebarWidth());
  const gutter = () => playerGutter(playerWidth());
  const contentWidth = () => Math.max(0, playerWidth() - gutter() * 2);
  const compactEpisodes = () => {
    const count = Math.max(
      props.drama.episode_count ?? 0,
      props.drama.episodes?.length ?? 0,
      seasonDetail.drama()?.episodes?.length ?? 0,
    );
    const gridWidth = contentWidth() - playerEpisodeLabelWidth() - space('sm') - space('xxs') * 2;
    return (
      seasons.items().length <= 1 && count > 0 && count <= playerEpisodeColumns(gridWidth, true)
    );
  };
  const stacked = () => stackedPlayer(playerWidth()) || compactEpisodes();
  const joinedRail = () =>
    props.layout.transport && !fullScreen() && !compactEpisodes() && (stacked() || railOpen());
  const mediaCorners = (): 'all' | 'left' | 'top' | 'none' => {
    if (tv || fullScreen()) return 'none';
    if (!joinedRail()) return 'all';
    return stacked() ? 'top' : 'left';
  };
  const mediaCornerRadius = () => {
    const corners = mediaCorners();
    if (corners === 'none') return { borderRadius: 0 };
    if (corners === 'all') return { borderRadius: radius('xl') };
    return corners === 'top'
      ? { borderTopLeftRadius: radius('xl'), borderTopRightRadius: radius('xl') }
      : { borderTopLeftRadius: radius('xl'), borderBottomLeftRadius: radius('xl') };
  };
  /** The portrait picture reads from window height in the theatre; full screen owns the window. */
  const stageHeight = () =>
    fullScreen()
      ? fullScreenPictureHeight()
      : stacked()
      ? stackedPictureHeight(contentWidth())
      : theatrePictureHeight();
  /** The stage's own width; the picture inside it is centred by `object-fit: contain`. */
  const stageWidth = () =>
    tv || fullScreen()
      ? windowSize().width
      : contentWidth() - (joinedRail() && !stacked() ? playerRailWidth() : 0);
  /** A picture narrower than the stage fades into its backdrop instead of ending at a seam. */
  const pictureMask = () =>
    pictureEdgeMask(
      stageWidth(),
      tv ? windowSize().height : stageHeight(),
      pictureAspect(),
    );
  let video: VideoRef | undefined;
  let playRef: ViewRef | undefined;
  let panelRef: ViewRef | undefined;
  let moreRef: ViewRef | undefined;
  let diagnosticsEntryRef: ViewRef | undefined;
  let diagnosticsCloseRef: ViewRef | undefined;
  let desktopDiagnosticsEntryRef: ViewRef | undefined;
  const diagnosticsFocus = createPersonalRowFocus(() => undefined);
  let stageRef: ViewRef | undefined;
  let fullScreenRef: ViewRef | undefined;
  /** The player is on its way out; a mode change it causes must not take the focus back. */
  let leaving = false;
  let restorePosition = 0;
  let seekingTo: number | undefined;
  let hadBackground = false;
  let firstLoad = true;
  let mediaRetry = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let diagnosticsSession: PlaybackDiagnosticSession | undefined;
  let telemetryRevision: number | undefined;
  const playingDrama = props.drama;
  const playingEpisode = props.episode;
  /** The service cover, preferring the website-safe fallback when one was supplied. */
  const poster = () =>
    props.drama.cover_fallback && props.drama.cover_fallback !== ''
      ? props.drama.cover_fallback
      : props.drama.cover;
  /** Facts the service actually supplied: no season number or runtime is invented here. */
  const playbackMeta = () => {
    const drama = props.drama;
    const total = drama.episode_count ?? drama.episodes?.length;
    return [
      t('episode.label', { episode: props.episode.index }),
      total ? t('episode.total', { count: total }) : '',
      ...(drama.tags ?? []),
    ]
      .filter(Boolean)
      .join(' · ');
  };
  /** The TV title already names the episode, so this line carries only the rest. */
  const episodeTotal = () => {
    const total = props.drama.episode_count ?? props.drama.episodes?.length;
    return total ? t('episode.total', { count: total }) : '';
  };
  const episodeCount = () =>
    props.drama.episode_count ?? props.drama.episodes?.length ?? seasons.items().length;
  /** Real cast when the detail supplied it; otherwise the service's own genre tags. */
  const stageBadges = () => {
    const detail = seasonDetail.drama();
    const actors = detail && 'actors' in detail && Array.isArray(detail.actors)
      ? detail.actors
      : [];
    if (actors.length > 0) {
      return actors
        .slice(0, 3)
        .map((actor) => t('player.actorBadge', { name: actorName(actor.name) }));
    }
    return (props.drama.tags ?? []).slice(0, 3);
  };
  const { session, statistics, statisticsSampleTime } = createPlayerStatistics(
    props.store,
    playingDrama,
    playingEpisode,
  );
  const checkpoint = () => {
    session.save();
  };
  const lease = createMediaLease({
    media,
    preparing,
    loaded,
    buffering,
    error: errorState,
    qualities,
    onPending: () => {
      video = undefined;
      telemetryRevision = undefined;
      pictureAspect.set(undefined);
    },
    onReady: (info, revision) => {
      telemetryRevision = revision;
      diagnosticsSession?.bind({
        vid: info.vid,
        quality: info.quality,
        video_codec: info.video_codec,
        content_length_bytes: info.content_length_bytes ?? undefined,
      });
    },
    onPrepareFailed: (reason) => {
      diagnosticsSession?.fail(
        'prepare',
        playbackDiagnosticErrorCode(reason),
        playbackDiagnosticFailureMessage(reason),
      );
      diagnosticsSession?.finalizeFailed();
    },
    onFailed: () => layer.set('controls'),
  });
  const enabled = () => loaded() && !error() && !preparing();
  const playPauseLabel = () => (paused() || !enabled() ? t('player.play') : t('player.pause'));
  /** Real playback eligibility: visible (including inactive) while not actually hidden. */
  const playbackVisible = () => playbackForeground(lifecycle(), active(), window?.state());
  const retainedInBackground = signal(false);
  const backgroundEnabled = () =>
    !tv && props.backgroundPlaybackAvailable === true
    && props.store.settings.backgroundPlayback();
  const playbackAllowed = () =>
    playbackVisible()
    || (active() && backgroundEnabled() && retainedInBackground());
  const running = () => enabled() && playbackAllowed() && !paused() && !buffering() && !completed();
  const playingIdentity = () => (running() && advancing() ? dramaIdentity(props.drama) : undefined);
  effect(() => {
    if (!running()) untracked(resetActivity);
  });
  const refresh = (retry = false) => {
    cancelSuccessor();
    checkpoint();
    statistics.reset();
    void statistics.flush(true);
    if (!firstLoad) restorePosition = position();
    preview.set(undefined);
    if (retry && diagnosticsSession) {
      diagnosticsSession.retryAttempt();
    } else {
      diagnosticsSession?.abandon();
      diagnosticsSession = props.store.playbackDiagnostics.begin({
        providerId: providerId(props.drama),
      });
    }
    telemetryRevision = undefined;
    const requestedQuality = quality();
    void lease.prepare(async (abort) => {
      try {
        return await play(props.drama, props.episode, abort, { quality: requestedQuality });
      } catch (reason) {
        // A saved default may not exist for this source or episode. Keep playback alive by
        // asking for automatic quality once, without flashing a preparation failure first.
        if (
          requestedQuality !== ''
          && !abort.aborted
          && reason instanceof CoreError
          && reason.code === 'PLAYBACK_QUALITY_UNAVAILABLE'
        ) {
          if (quality() === requestedQuality) quality.set('');
          return await play(props.drama, props.episode, abort, { quality: '' });
        }
        throw reason;
      }
    });
  };
  const commitVolume = (value: number) => {
    if (props.store.settings.rememberVolume()) props.store.settings.setVolume(value);
  };
  const seek = (value: number) => {
    cancelSuccessor();
    if (!active() || !windowFocused(lifecycle()) || !enabled() || !Number.isFinite(value)) return;
    resetActivity();
    statistics.reset();
    const next = Math.min(duration(), Math.max(0, value));
    session.seed(next, duration());
    seekingTo = next;
    position.set(next);
    preview.set(undefined);
    video?.seek(next);
    interaction.update((value) => value + 1);
  };
  const next = () =>
    props.drama.episodes?.find(
      (episode) => episode.index === props.episode.index + 1 && !episode.locked,
    );
  const startEpisode = (drama: Drama, candidate: Episode, automatic = false) => {
    if (disposed || !active() || !playbackAllowed()) return;
    // Manual choices require focused input; same-season autoplay follows visible playback.
    if (!automatic && !windowFocused(lifecycle())) return;
    const episode = seasonEpisode(drama, candidate);
    if (!episode) return;
    cancelSuccessor();
    if (
      dramaIdentity(drama) === dramaIdentity(props.drama)
      && contentEpisodeIdentity(drama, episode)
        === contentEpisodeIdentity(props.drama, props.episode)
    ) {
      closePanel();
      return;
    }
    statistics.reset();
    void statistics.flush(true);
    checkpoint();
    props.store.nav.replace({
      name: 'player',
      drama,
      episode,
      backgroundContinuation: automatic && !playbackVisible() && retainedInBackground(),
    });
  };
  const selectEpisode = (drama: Drama, episode: Episode) => {
    cancelSuccessor();
    if (
      !seasonDetail.drama()
      || dramaIdentity(seasonDetail.drama()!) !== dramaIdentity(drama)
      || seasons.selectedId() !== drama.series_id
    ) {
      return;
    }
    startEpisode(drama, episode);
  };
  const nextEpisode = (automatic = false) => {
    cancelSuccessor();
    const episode = next();
    if (episode) startEpisode(props.drama, episode, automatic);
  };
  const nextSeason = async (retry = false) => {
    // Cross-season authorization and its asynchronous result both require current window focus.
    if (
      disposed
      || !active()
      || !windowFocused(lifecycle())
      || error()
      || !completed()
      || !isFinalEpisode(props.drama, props.episode)
    ) {
      return;
    }
    const revision = ++successorRevision;
    const drama = props.drama;
    const episode = props.episode;
    const result = await (retry ? seasons.retryNext() : seasons.next(drama, episode));
    if (
      !result
      || disposed
      || revision !== successorRevision
      || !active()
      || !windowFocused(lifecycle())
      || error()
      || !completed()
      || dramaIdentity(props.drama) !== dramaIdentity(drama)
      || contentEpisodeIdentity(props.drama, props.episode)
        !== contentEpisodeIdentity(drama, episode)
    ) {
      return;
    }
    startEpisode(result.drama, result.episode);
  };
  const toggle = () => {
    if (!active() || !windowFocused(lifecycle())) return;
    cancelSuccessor();
    if (!enabled()) return;
    resetActivity();
    statistics.reset();
    if (completed()) {
      session.restart();
      seek(0);
      completed.set(false);
    }
    paused.update((value) => !value);
    if (paused()) {
      diagnosticsSession?.lockFirstFrame();
      checkpoint();
    }
    interaction.update((value) => value + 1);
  };
  const closePanel = () => {
    panel.set(false);
    layer.set('controls');
    keyboardEngaged.set(true);
    // Deferred control focus must never reactivate a visible inactive window.
    requestAnimationFrame(() => {
      if (windowFocused(lifecycle())) panelRef?.focus();
    });
  };
  const sideRail = () => props.layout.sideRail && !fullScreen() && !stacked() && !compactEpisodes();
  const closeRail = () => {
    railOpen.set(false);
    layer.set('controls');
    keyboardEngaged.set(true);
    interaction.update((value) => value + 1);
    requestAnimationFrame(() => {
      if (windowFocused(lifecycle())) panelRef?.focus();
    });
  };
  const openEpisodes = () => {
    if (sideRail()) {
      railOpen.set(true);
      layer.set('controls');
      keyboardEngaged.set(true);
      interaction.update((value) => value + 1);
      return;
    }
    panel.set(true);
    layer.set('episode-panel');
  };
  const showControls = () => {
    layer.set('controls');
    keyboardEngaged.set(true);
    requestAnimationFrame(() => {
      if (windowFocused(lifecycle())) (enabled() ? playRef : panelRef)?.focus();
    });
  };
  /** Pointer motion reveals the picture's chrome without taking keyboard focus from the page. */
  const revealControls = () => {
    if (panel() || more() || diagnosticsOpen()) return;
    if (layer() !== 'controls') layer.set('controls');
    keyboardEngaged.set(false);
    interaction.update((value) => value + 1);
  };
  const holdControls = () => {
    if (panel() || more() || diagnosticsOpen()) return;
    controlsHovered.set(true);
    interaction.update((value) => value + 1);
  };
  const releaseControls = () => {
    controlsHovered.set(false);
    interaction.update((value) => value + 1);
  };
  /** Keyboard entry reveals the chrome even when the pointer never moved over it. */
  const engageControls = () => {
    if (panel() || more() || diagnosticsOpen()) return;
    if (layer() !== 'controls') layer.set('controls');
    keyboardEngaged.set(true);
    interaction.update((value) => value + 1);
  };
  const closeMore = () => {
    more.set(false);
    keyboardEngaged.set(true);
    requestAnimationFrame(() => {
      if (windowFocused(lifecycle())) moreRef?.focus();
    });
  };
  /**
   * Closing the HUD puts the user back where they entered from: the TV playback-settings panel
   * with its diagnostics row focused, or the desktop transport button.
   */
  const queueDiagnosticsFocus = (open: boolean, target: () => ViewRef | undefined) => {
    props.store.noteFocusIntent();
    const ownsIntent = props.store.focusGuard();
    diagnosticsFocus.queue(
      () =>
        !disposed && !leaving && active() && lifecycle() !== 'background'
        && diagnosticsOpen() === open && ownsIntent(),
      () => ({ ref: target() }),
    );
  };
  const closeDiagnostics = () => {
    diagnosticsOpen.set(false);
    keyboardEngaged.set(true);
    if (tv) {
      more.set(true);
      queueDiagnosticsFocus(false, () => diagnosticsEntryRef);
      return;
    }
    queueDiagnosticsFocus(false, () => desktopDiagnosticsEntryRef);
  };
  /** The HUD sits over the picture, so the playback-settings sheet yields to it on TV. */
  const openDiagnostics = () => {
    more.set(false);
    diagnosticsOpen.set(true);
    queueDiagnosticsFocus(true, () => diagnosticsCloseRef);
  };
  const discardDiagnostics = (preserveFailure = false) => {
    if (preserveFailure && (retryTimer !== undefined || error())) {
      diagnosticsSession?.finalizeFailed();
    }
    diagnosticsSession?.abandon();
    diagnosticsSession = undefined;
    telemetryRevision = undefined;
  };
  const hideControls = (focusStage = true) => {
    controlsHovered.set(false);
    layer.set('hidden');
    keyboardEngaged.set(false);
    if (focusStage) {
      requestAnimationFrame(() => {
        if (windowFocused(lifecycle())) stageRef?.focus();
      });
    }
  };
  const leave = () => {
    cancelSuccessor();
    checkpoint();
    statistics.reset();
    void statistics.flush(true);
    leaving = true;
    discardDiagnostics(true);
    if (fullScreen()) window?.restore();
    props.store.nav.pop();
  };
  const back = () => {
    cancelSuccessor();
    if (panel()) {
      closePanel();
      return;
    }
    if (diagnosticsOpen()) {
      closeDiagnostics();
      return;
    }
    if (more()) {
      closeMore();
      return;
    }
    if (props.layout.seekPreviewBack && tv && layer() === 'seek-preview') {
      preview.set(undefined);
      hideControls();
      return;
    }
    // A failed stream has no playback to guard: BACK leaves the player instead of hiding
    // controls — that would strand focus on the full-stage action and draw its outline across
    // the whole picture. The error card keeps only retry; return stays on this Back affordance.
    if (props.layout.backHidesControls && tv && layer() === 'controls' && !error()) {
      hideControls();
      return;
    }
    if (fullScreen()) {
      window?.restore();
      return;
    }
    leave();
  };
  effect(() => {
    if (active()) return props.store.registerPlayerBack(back);
  });
  effect(() => {
    if (active()) return props.store.registerPlayerCheckpoint(checkpoint);
  });
  const previewSeek = (delta: number) => {
    cancelSuccessor();
    if (!enabled()) {
      showControls();
      return;
    }
    preview.set(Math.min(duration(), Math.max(0, (preview() ?? position()) + delta)));
    layer.set('seek-preview');
  };
  const confirmPreview = () => {
    if (preview() !== undefined) seek(preview()!);
    showControls();
  };
  effect(() => {
    if (!active()) return;
    // Host playback commands are input, so they require focus even while media keeps running.
    return props.store.registerPlayerCommand((command) => {
      if (
        !active()
        || !windowFocused(lifecycle())
        || panel()
        || more()
        || diagnosticsOpen()
        || menuOpen()
      ) {
        return;
      }
      if (command === 'reveal') showControls();
      else if (command === 'preview-back') previewSeek(-seekStep());
      else if (command === 'preview-forward') previewSeek(seekStep());
      else if (command === 'confirm') confirmPreview();
      else if (command === 'toggle') {
        toggle();
        if (paused()) showControls();
      } else if (command === 'play' && (paused() || completed())) toggle();
      else if (command === 'pause') {
        cancelSuccessor();
        if (!paused()) toggle();
        showControls();
      } else if (command === 'next') nextEpisode();
      else if (command === 'seek-back') seek(position() - seekStep());
      else if (command === 'seek-forward') seek(position() + seekStep());
    });
  });
  const fullscreen = () => {
    if (!window) return;
    window.toggleFullScreen();
    keyboardEngaged.set(true);
  };
  // Leaving full screen rebuilds the page's top row and rail around the controls, whether the
  // button or the host's own exit (Escape) did it; the trigger takes the focus back afterwards.
  // Leaving the player also restores the mode, but that page's own source focus wins.
  let wasFullScreen = false;
  effect(() => {
    const current = fullScreen();
    untracked(() => {
      if (current) {
        wasFullScreen = true;
        return;
      }
      if (!wasFullScreen) return;
      wasFullScreen = false;
      if (disposed || leaving) return;
      keyboardEngaged.set(true);
      requestAnimationFrame(() => {
        if (!disposed && !leaving && windowFocused(lifecycle())) fullScreenRef?.focus();
      });
    });
  });
  effect(() => {
    const foreground = playbackVisible();
    const background = backgroundEnabled();
    const currentLifecycle = lifecycle();
    const currentWindow = window?.state();
    const pageActive = active();
    untracked(() => {
      if (foreground) {
        retainedInBackground.set(false);
        if (firstLoad || hadBackground) {
          hadBackground = false;
          refresh();
          firstLoad = false;
        }
      } else if (
        !hadBackground && retainBackgroundPlayback({
          target: tv ? 'tv' : 'desktop',
          supported: props.backgroundPlaybackAvailable === true,
          enabled: background,
          pageActive,
          lifecycle: currentLifecycle,
          window: currentWindow,
          started: !firstLoad || props.backgroundContinuation === true,
          paused: paused(),
          completed: completed(),
          failed: !!error(),
        })
      ) {
        retainedInBackground.set(true);
        checkpoint();
        if (firstLoad) {
          refresh();
          firstLoad = false;
        }
      } else {
        retainedInBackground.set(false);
        cancelSuccessor();
        diagnosticsSession?.lockFirstFrame();
        paused.set(true);
        checkpoint();
        statistics.reset();
        void statistics.flush(true);
        hadBackground = true;
        restorePosition = position();
        lease.stop();
        media.set(undefined);
        loaded.set(false);
        preparing.set(false);
        discardDiagnostics(true);
      }
    });
  });
  effect(() => {
    if (
      !active()
      || layer() !== 'controls'
      || paused()
      || !enabled()
      || buffering()
      || panel()
      || more()
      || diagnosticsOpen()
      || menuOpen()
      || preview() !== undefined
      || keyboardEngaged()
      || controlsHovered()
      || completed()
    ) {
      return;
    }
    interaction();
    const timer = setTimeout(() => hideControls(tv), props.layout.hideDelay);
    return () => clearTimeout(timer);
  });
  effect(() => {
    if (
      !active() || !windowFocused(lifecycle()) || panel() || more() || diagnosticsOpen()
      || menuOpen()
    ) return;
    const shortcuts = props.store.settings.playbackShortcuts();
    const removers = [
      keymap.bind(shortcuts.reveal, engageControls, {
        when: 'notEditing',
        passThrough: true,
      }),
    ];
    // Focused sliders, selects and buttons own their arrows and Space after keyboard navigation.
    if (!keyboardEngaged()) {
      removers.push(
        keymap.bind(
          shortcuts.toggle,
          () => {
            revealControls();
            toggle();
          },
          { when: 'notEditing' },
        ),
      );
    }
    if (props.layout.arrowSeek && !keyboardEngaged()) {
      removers.push(
        keymap.bind(
          shortcuts.seekBack,
          () => {
            revealControls();
            seek(position() - seekStep());
          },
          { when: 'notEditing', repeat: true },
        ),
      );
      removers.push(
        keymap.bind(
          shortcuts.seekForward,
          () => {
            revealControls();
            seek(position() + seekStep());
          },
          { when: 'notEditing', repeat: true },
        ),
      );
    }
    return () => removers.forEach((remove) => remove());
  });
  // The HUD is not a dialog, so it owns its dismissal key while it is open.
  effect(() => {
    if (!active() || !windowFocused(lifecycle()) || !diagnosticsOpen()) return;
    return keymap.bind('escape', closeDiagnostics, { when: 'always', overFocused: true });
  });
  effect(() => {
    if (
      !props.layout.previewKeys
      || !active()
      || !windowFocused(lifecycle())
      || panel()
      || more()
      || diagnosticsOpen()
      || menuOpen()
      || (layer() !== 'hidden' && layer() !== 'seek-preview')
    ) {
      return;
    }
    const removers = [
      keymap.bind('left', () => previewSeek(-seekStep()), { when: 'notEditing', repeat: true }),
      keymap.bind('right', () => previewSeek(seekStep()), { when: 'notEditing', repeat: true }),
      keymap.bind('enter', confirmPreview, { when: 'notEditing' }),
    ];
    return () => removers.forEach((remove) => remove());
  });
  effect(() => {
    if (
      !tv
      || !active()
      || !windowFocused(lifecycle())
      || panel()
      || more()
      || diagnosticsOpen()
      || menuOpen()
      || layer() !== 'hidden'
    ) {
      return;
    }
    const removers = [
      keymap.bind('up', openEpisodes, { when: 'notEditing' }),
      keymap.bind('down', showControls, { when: 'notEditing' }),
    ];
    return () => removers.forEach((remove) => remove());
  });
  effect(() => {
    if (!active()) return;
    return subscribePlaybackTelemetry((event) => {
      const revision = telemetryRevision;
      if (revision === undefined || !lease.current(revision)) return;
      if (event.kind === 'first-frame') {
        diagnosticsSession?.firstFrame(event.binding);
      } else {
        diagnosticsSession?.frameCounter(
          event.binding,
          event.dropped_frames,
          event.total_frames,
        );
      }
    });
  });
  cleanup(() => {
    disposed = true;
    leaving = true;
    resetActivity();
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    cancelSuccessor();
    checkpoint();
    discardDiagnostics(true);
    void statistics.dispose();
    lease.dispose();
    if (fullScreen()) window?.restore();
  });

  const Rail = props.episodeRailRenderer ?? PlayerEpisodeRail;
  const activeDiagnosticRows = () =>
    playbackDiagnosticRows(
      props.store.playbackDiagnostics.active(),
      (providerId) => props.store.providerName(providerId),
    );
  /** Keep the floating summary inside the picture frame and clear of its rounded corners. */
  const diagnosticsOverlayMetrics = () => {
    const top = tv ? Math.max(space('lg'), safeFrameInsets().top) : space('md');
    const left = tv ? Math.max(space('lg'), safeFrameInsets().left) : space('md');
    const right = tv ? Math.max(space('lg'), safeFrameInsets().right) : space('md');
    const bottom = tv ? Math.max(space('lg'), safeFrameInsets().bottom) : space('md');
    const frameHeight = tv ? windowSize().height : stageHeight();
    const frameWidth = contentWidth() - (joinedRail() && !stacked() ? playerRailWidth() : 0);
    return {
      top,
      left,
      width: Math.min(328, Math.max(200, frameWidth - left - right)),
      maxHeight: Math.max(space('3xl') * 4, frameHeight - top - bottom),
    };
  };
  const desktopEpisodes = (compact: boolean) => (
    <Rail
      seasons={seasons}
      detail={seasonDetail}
      drama={props.drama}
      episode={props.episode}
      width={stacked()
        ? contentWidth() - (joinedRail() && !dark() ? border * 2 : 0)
        : playerRailWidth()}
      height={!compact && !stacked() ? stageHeight() : undefined}
      stacked={stacked()}
      compact={compact}
      playingIdentity={playingIdentity()}
      resume={props.store.resume}
      cinema={dark()}
      joined={joinedRail() ? (stacked() ? 'top' : 'left') : undefined}
      onBrowse={cancelSuccessor}
      onSelect={selectEpisode}
      onClose={compact || stacked() ? undefined : closeRail}
    />
  );

  return (
    <ThemeScope appearance={colorScheme()} testID='player' class='flex-1 bg-background'>
      <If when={props.layout.transport && !fullScreen()}>
        <View
          testID='player-heading'
          class='flex-row items-center shrink-0'
          style={{ paddingHorizontal: gutter(), paddingVertical: space('sm'), gap: space('sm') }}
        >
          <CinemaButton
            testID='player-back'
            icon={ChevronLeft}
            iconOnly
            transport
            quiet
            label={props.store.backLabel()}
            onPress={leave}
          />
          <View
            class='flex-1 min-w-0'
            style={{ gap: space('xxs') }}
            accessible
            accessibilityLabel={t('player.heading', {
              provider: props.store.providerName(props.drama.provider_id),
              title: dramaTitle(props.drama.title),
              episode: props.episode.index,
            })}
          >
            <CinemaText testID='player-heading-meta' appearance='page' variant='time' lines={1}>
              {playbackMeta()}
            </CinemaText>
          </View>
        </View>
      </If>
      <Scroll
        testID='player-media-scroll'
        class='flex-1 min-h-0 min-w-0'
        contentStyle={{
          width: '100%',
          flexGrow: 1,
          paddingHorizontal: tv || fullScreen() ? 0 : gutter(),
          // The side rail ends with the picture; only the stacked episode grid needs room below.
          paddingBottom: tv || fullScreen() || !stacked() ? 0 : space('3xl') * 5,
        }}
      >
        <View
          testID='player-theatre'
          class={tv || fullScreen()
            ? 'w-full'
            : joinedRail()
            ? `${stacked() ? 'flex-col' : 'flex-row'} overflow-hidden ${
              dark() ? 'bg-cinema-control' : 'border border-border bg-card'
            }`
            : stacked()
            ? 'flex-col'
            : 'flex-row items-start'}
          style={{
            ...(tv ? { height: '100%' } : {}),
            ...(joinedRail() ? { borderRadius: radius('xl') } : {}),
            gap: tv || fullScreen() || joinedRail() ? 0 : space('lg'),
          }}
        >
          <View
            class={tv || fullScreen() || stacked() ? 'w-full min-w-0' : 'flex-1 min-w-0'}
            style={tv ? { height: '100%' } : undefined}
          >
            <View
              testID='player-media-frame'
              class='relative bg-cinema overflow-hidden'
              onMouseMove={tv ? undefined : revealControls}
              style={{
                height: tv ? '100%' : undefined,
                ...mediaCornerRadius(),
              }}
            >
              <CinemaStage
                // The resting poster composition is a desktop reading of the draft. TV draws its
                // own full-stage video with overlay controls, so it keeps no poster layer.
                image={tv ? undefined : poster()}
                imageTitle={dramaTitle(props.drama.title)}
                posterVisible={!loaded()}
                height={tv ? windowSize().height : stageHeight()}
                corners={mediaCorners()}
              >
                <View class='absolute inset-0' style={{ maskImage: pictureMask() }}>
                  <Each of={media() ? [media()!] : []} key={(value) => value.revision}>
                    {(value) => (
                      <MediaRenderer
                        representation={value()}
                        paused={paused() || !playbackAllowed() || !!error()}
                        audioSession={tv ? 'default' : 'playback'}
                        volume={volume()}
                        rate={Number(rate())}
                        current={lease.current}
                        onRef={(ref) => {
                          video = ref;
                        }}
                        onLoad={(info) => {
                          const total = info.duration;
                          diagnosticsSession?.loaded({
                            duration: total,
                            width: info.width,
                            height: info.height,
                          });
                          resetActivity();
                          statistics.reset();
                          duration.set(total);
                          loaded.set(true);
                          buffering.set(false);
                          const resume = props.store.settings.rememberPosition()
                            ? props.store.resume(props.drama)
                            : undefined;
                          const saved = dramaIdentity(resume?.drama ?? props.drama)
                                === dramaIdentity(props.drama)
                              && resume?.video_id === props.episode.video_id
                              && !resume.completed
                            ? (resume.position ?? 0)
                            : 0;
                          const start = restorePosition > 0 && total > 0
                            ? Math.min(restorePosition, total)
                            : saved > 0 && total > 3 && saved < total - 3
                            ? saved
                            : 0;
                          session.seed(start, total);
                          position.set(start);
                          seekingTo = start > 0 ? start : undefined;
                          if (start > 0) {
                            const owner = media()?.revision;
                            // Apply restoration after the host's initial source and pause props settle.
                            requestAnimationFrame(() => {
                              if (
                                owner !== undefined
                                && lease.current(owner)
                                && seekingTo !== undefined
                              ) {
                                video?.seek(seekingTo);
                              }
                            });
                          }
                          restorePosition = 0;
                        }}
                        onProgress={(time, total) => {
                          if (
                            completed()
                            || error()
                            || !loaded()
                            || !playbackAllowed()
                          ) return;
                          diagnosticsSession?.progress(total);
                          if (seekingTo !== undefined) {
                            if (Math.abs(time - seekingTo) > Math.max(1, Number(rate()) + 0.5)) {
                              return;
                            }
                            seekingTo = undefined;
                            statistics.reset();
                            session.seed(time, total);
                            position.set(time);
                            duration.set(total);
                            return;
                          }
                          advancing.set(running() ? activity.update(time) : false);
                          if (activityTimer !== undefined) clearTimeout(activityTimer);
                          activityTimer = setTimeout(() => {
                            resetActivity();
                            statistics.reset();
                          }, 5000);
                          statistics.observe({
                            at: statisticsSampleTime(),
                            position: time,
                            rate: Number(rate()),
                            active: playbackAllowed(),
                            ready: loaded(),
                            paused: paused(),
                            buffering: buffering(),
                            ended: completed(),
                            seeking: seekingTo !== undefined,
                            type: watchContentType(playingDrama.content_type),
                            genre: playingDrama.tags?.[0],
                          });
                          position.set(time);
                          duration.set(total);
                          session.update(time, total, !paused() && !buffering() && loaded());
                        }}
                        onBuffer={(value) => {
                          if (value) statistics.reset();
                          buffering.set(value);
                        }}
                        onError={(failure, revision) => {
                          const code = failure.code && videoErrorCodes.has(failure.code)
                            ? failure.code
                            : 'VIDEO_UNKNOWN_ERROR';
                          if (retryTimer !== undefined) return;
                          diagnosticsSession?.fail(
                            loaded() ? 'playback' : 'load',
                            code,
                            playbackDiagnosticFailureMessage(failure),
                          );
                          cancelSuccessor();
                          statistics.reset();
                          void statistics.flush(true);
                          buffering.set(false);
                          paused.set(true);
                          layer.set('controls');
                          // The failure card is the only recovery there is, and it sits on the
                          // stage the sheet covers. Leaving 选集 or 播放设置 open hides the retry
                          // and 返回详情 behind a modal panel the error did not come from.
                          panel.set(false);
                          more.set(false);
                          diagnosticsOpen.set(false);
                          if (code === 'VIDEO_UNKNOWN_ERROR' && !mediaRetry && playbackVisible()) {
                            mediaRetry = true;
                            console.warn('播放媒体失败，自动重试', { code, revision });
                            buffering.set(true);
                            retryTimer = setTimeout(() => {
                              retryTimer = undefined;
                              if (disposed || !playbackVisible()) return;
                              paused.set(false);
                              refresh(true);
                            }, 1200);
                            return;
                          }
                          diagnosticsSession?.finalizeFailed();
                          console.warn('播放媒体失败', { code, revision });
                          errorState.set(text('player.playbackFailed'));
                        }}
                        onEnd={() => {
                          if (
                            completed()
                            || error()
                            || !loaded()
                            || !playbackAllowed()
                            || paused()
                          ) {
                            return;
                          }
                          diagnosticsSession?.end();
                          session.end();
                          statistics.reset();
                          void statistics.flush(true);
                          completed.set(true);
                          paused.set(true);
                          layer.set('controls');
                          const successor = playbackSuccessor(
                            {
                              autoplayNext: props.store.settings.autoplayNext(),
                              autoplayNextSeason: props.store.settings.autoplayNextSeason(),
                            },
                            !!next(),
                            isFinalEpisode(props.drama, props.episode),
                          );
                          if (successor === 'next-episode') nextEpisode(true);
                          else if (successor === 'next-season') void nextSeason();
                        }}
                      />
                    )}
                  </Each>
                  <CinemaStageAction
                    label={tv
                      ? layer() === 'seek-preview'
                        ? t('player.stageAction.confirmSeek')
                        : t('player.stageAction.showControls')
                      : paused()
                      ? t('player.stageAction.play')
                      : t('player.stageAction.pause')}
                    showPlay={props.layout.showPlay && paused() && !buffering() && !completed()
                      && !error()}
                    disabled={tv ? layer() !== 'hidden' && layer() !== 'seek-preview' : !enabled()}
                    buttonRef={(ref) => {
                      stageRef = ref;
                    }}
                    onPress={tv
                      ? layer() === 'seek-preview'
                        ? confirmPreview
                        : showControls
                      : () => {
                        revealControls();
                        toggle();
                      }}
                  />
                  <If when={preparing() || buffering() || error() || completed()}>
                    <View
                      class='absolute inset-0 items-center justify-center bg-cinema/70 p-6'
                      // Own the frame's radius here: on Web a backdrop-filter layer escapes the
                      // parent's rounded clip and would show square corners over the picture.
                      style={{
                        backdropFilter: cinemaBackdropFilter,
                        ...mediaCornerRadius(),
                      }}
                    >
                      <View
                        class='items-center w-full'
                        style={{ gap: space('lg'), maxWidth: overlayMeasure }}
                      >
                        <If when={error()}>
                          <View
                            accessibilityElementsHidden
                            class='items-center justify-center rounded-full bg-destructive/15 shrink-0'
                            style={{ width: failureMarkSide(), height: failureMarkSide() }}
                          >
                            <Icon
                              icon={CircleAlert}
                              class='text-destructive'
                              size={controlMetrics('lg').iconSize}
                            />
                          </View>
                          <View class='items-center w-full' style={{ gap: space('xs') }}>
                            <CinemaText variant='title' align='center'>
                              {t('player.errorTitle')}
                            </CinemaText>
                            <CinemaText align='center'>
                              {t('player.source', {
                                provider: props.store.providerName(props.drama.provider_id),
                              })}
                            </CinemaText>
                            <If when={!toastErrors}>
                              <CinemaText align='center'>{error()}</CinemaText>
                            </If>
                          </View>
                          <CinemaButton
                            testID='player-retry'
                            label={t('player.retry')}
                            onPress={() => refresh(false)}
                          />
                        </If>
                        <If when={!error()}>
                          <CinemaText variant='title' align='center'>
                            {completed()
                              ? t('player.ended')
                              : preparing()
                              ? t('player.preparing')
                              : t('player.buffering')}
                          </CinemaText>
                        </If>
                        <If when={completed() && !next()}>
                          <If when={seasons.nextLoading()}>
                            <CinemaText align='center'>{t('player.loadingNextSeason')}</CinemaText>
                          </If>
                          <If when={seasons.nextStatus()}>
                            <CinemaText align='center'>{seasons.nextStatus()}</CinemaText>
                          </If>
                          <If when={seasons.nextError()}>
                            <If when={!toastErrors}>
                              <CinemaText align='center'>{seasons.nextError()}</CinemaText>
                            </If>
                            <CinemaButton
                              testID='player-next-season-retry'
                              label={t('player.nextSeasonRetry')}
                              onPress={() => void nextSeason(true)}
                            />
                          </If>
                          <CinemaButton label={t('player.replay')} icon={Play} onPress={toggle} />
                        </If>
                      </View>
                    </View>
                  </If>
                </View>
              </CinemaStage>
              <If when={props.layout.transport}>
                <PlayerActions
                  store={props.store}
                  drama={props.drama}
                  active={active}
                  overlay
                  visible={layer() !== 'hidden' && !diagnosticsOpen()}
                  onInteract={revealControls}
                  onHoverStart={holdControls}
                  onHoverEnd={releaseControls}
                />
              </If>
              <If when={tv}>
                <CinemaControls
                  visible={layer() !== 'hidden' && !diagnosticsOpen()}
                  variant='top-overlay'
                >
                  <View class='flex-row items-center' style={{ gap: space('sm') }}>
                    <BackButton
                      testID='player-controls-back'
                      tone='cinema'
                      label={props.store.backLabel()}
                      onPress={leave}
                    />
                    <View class='min-w-0 flex-1'>
                      <CinemaText variant='title' lines={1}>
                        {t('player.heading', {
                          provider: props.store.providerName(props.drama.provider_id),
                          title: dramaTitle(props.drama.title),
                          episode: props.episode.index,
                        })}
                      </CinemaText>
                    </View>
                    <CinemaText>{episodeTotal()}</CinemaText>
                  </View>
                </CinemaControls>
                <CinemaControls
                  visible={layer() !== 'hidden' && !diagnosticsOpen()}
                  variant='overlay'
                >
                  <If when={layer() === 'seek-preview'}>
                    <CinemaText variant='preview'>
                      {t('player.seekPreview', { time: timeLabel(preview() ?? position()) })}
                    </CinemaText>
                  </If>
                  <View class='flex-row items-center' style={{ gap: space('sm') }}>
                    <CinemaSlider
                      testID='player-timeline'
                      label={t('player.progress')}
                      tv
                      value={preview() ?? position()}
                      max={duration()}
                      disabled={!enabled()}
                      onChange={(value) => {
                        cancelSuccessor();
                        preview.set(value);
                        interaction.update((value) => value + 1);
                      }}
                      onCommit={seek}
                    />
                    <CinemaText>
                      {timeLabel(preview() ?? position())} /{' '}
                      {timeLabel(duration() > 0 ? duration() : undefined)}
                    </CinemaText>
                  </View>
                  <View class='flex-row flex-wrap items-center' style={{ gap: space('xs') }}>
                    <View class='flex-row flex-wrap items-center' style={{ gap: space('xs') }}>
                      <TvControlButton
                        label={playPauseLabel()}
                        icon={paused() || !enabled() ? Play : Pause}
                        disabled={!enabled()}
                        buttonRef={(ref) => {
                          playRef = ref;
                        }}
                        onPress={toggle}
                      />
                      <TvControlButton
                        label={t('player.backSeconds', { seconds: seekStep() })}
                        icon={ChevronLeft}
                        disabled={!enabled()}
                        onPress={() => seek(position() - seekStep())}
                      />
                      <TvControlButton
                        label={t('player.forwardSeconds', { seconds: seekStep() })}
                        endIcon={ChevronRight}
                        disabled={!enabled()}
                        onPress={() => seek(position() + seekStep())}
                      />
                      <TvControlButton
                        label={t('player.nextEpisode')}
                        icon={SkipForward}
                        disabled={!next()}
                        onPress={nextEpisode}
                      />
                    </View>
                    <View
                      class='flex-row items-center'
                      style={{ gap: space('xs'), marginLeft: 'auto' }}
                    >
                      <TvControlButton
                        testID='player-episode-panel'
                        label={t('episode.episodes')}
                        icon={List}
                        buttonRef={(ref) => {
                          panelRef = ref;
                        }}
                        onPress={() => {
                          panel.set(true);
                          layer.set('episode-panel');
                        }}
                      />
                      <TvControlButton
                        testID='player-more'
                        label={t('player.more')}
                        icon={Settings}
                        buttonRef={(ref) => {
                          moreRef = ref;
                        }}
                        onPress={() => {
                          diagnosticsOpen.set(false);
                          more.set(true);
                        }}
                      />
                    </View>
                  </View>
                </CinemaControls>
              </If>
              <If when={props.layout.transport}>
                <CinemaControls
                  visible={layer() !== 'hidden' && !diagnosticsOpen()}
                  variant='media'
                  passThrough={!!error()}
                  onMouseEnter={holdControls}
                  onMouseLeave={releaseControls}
                >
                  <View
                    style={{
                      width: '100%',
                      ...(error() ? { pointerEvents: 'box-none' as const } : {}),
                    }}
                  >
                    <View
                      style={{
                        paddingLeft: Math.max(space('lg'), safeFrameInsets().left),
                        paddingRight: Math.max(space('lg'), safeFrameInsets().right),
                        paddingTop: space('md'),
                        gap: space('sm'),
                        maxWidth: Math.max(288, Math.min(368, contentWidth() - space('3xl') * 2)),
                        ...(error() ? { pointerEvents: 'box-none' as const } : {}),
                      }}
                    >
                      <CinemaText
                        testID='player-stage-title'
                        variant='stage-info'
                        headingLevel={2}
                        lines={1}
                      >
                        {dramaTitle(props.drama.title)}
                      </CinemaText>
                      <If when={stageBadges().length > 0}>
                        <View class='flex-row flex-wrap' style={{ gap: 6 }}>
                          <Each of={stageBadges()} key={(badge) => badge}>
                            {(badge) => (
                              <View
                                style={{
                                  paddingHorizontal: 6,
                                  paddingVertical: 2,
                                  borderRadius: 4,
                                  backgroundColor: token('cinema-active'),
                                }}
                              >
                                <CinemaText variant='tag' lines={1}>
                                  {badge()}
                                </CinemaText>
                              </View>
                            )}
                          </Each>
                        </View>
                      </If>
                      <CinemaButton
                        testID='player-stage-episodes'
                        label={t('episode.episodes')}
                        displayLabel={t('player.episodesDisplay', { count: episodeCount() })}
                        endIcon={ChevronRight}
                        quiet
                        labelStyle={{ color: token('cinema-foreground') }}
                        iconClass='text-cinema-foreground'
                        style={{
                          width: '100%',
                          height: controlMetrics('lg').height,
                          borderRadius: radius('md'),
                          backgroundColor: token('cinema-active'),
                          justifyContent: 'space-between',
                        }}
                        buttonRef={(ref) => {
                          panelRef = ref;
                        }}
                        onPress={openEpisodes}
                      />
                    </View>
                    <View
                      class='flex-row'
                      style={{
                        paddingLeft: Math.max(space('lg'), safeFrameInsets().left),
                        paddingRight: Math.max(space('lg'), safeFrameInsets().right),
                      }}
                    >
                      <CinemaSlider
                        testID='player-timeline'
                        label={t('player.progress')}
                        media
                        value={preview() ?? position()}
                        max={duration()}
                        disabled={!enabled()}
                        onChange={(value) => {
                          cancelSuccessor();
                          preview.set(value);
                          interaction.update((value) => value + 1);
                        }}
                        onCommit={seek}
                      />
                    </View>
                    <View
                      class='flex-row items-center'
                      style={{
                        paddingLeft: Math.max(space('lg'), safeFrameInsets().left),
                        paddingRight: Math.max(space('lg'), safeFrameInsets().right),
                        paddingTop: space('sm'),
                        paddingBottom: Math.max(space('sm'), safeFrameInsets().bottom),
                        gap: space('xs'),
                      }}
                    >
                      <CinemaButton
                        media
                        iconOnly
                        label={playPauseLabel()}
                        icon={paused() || !enabled() ? Play : Pause}
                        disabled={!enabled()}
                        buttonRef={(ref) => {
                          playRef = ref;
                        }}
                        onPress={toggle}
                      />
                      <CinemaButton
                        media
                        iconOnly
                        label={t('player.nextEpisode')}
                        icon={SkipForward}
                        disabled={!next()}
                        onPress={nextEpisode}
                      />
                      <View style={{ paddingLeft: space('sm') }}>
                        <CinemaText variant='preview'>
                          {timeLabel(preview() ?? position())}/
                          {timeLabel(duration() > 0 ? duration() : undefined)}
                        </CinemaText>
                      </View>
                      <View class='flex-1' />
                      <CinemaMenu
                        testID='player-quality'
                        label={t('player.quality')}
                        value={quality()}
                        displayValue={quality() || media()?.info.quality || t('player.qualityAuto')}
                        items={[
                          { value: '', title: t('player.qualityAuto') },
                          ...qualities().map((value) => ({ value, title: value })),
                        ]}
                        disabled={!enabled()}
                        onChange={(value) => {
                          quality.set(value);
                          refresh();
                        }}
                        onOpenChange={menuOpen.set}
                      />
                      <CinemaMenu
                        testID='player-rate'
                        label={t('player.speed')}
                        value={rate()}
                        displayValue={t('player.speedShort')}
                        items={PLAYBACK_RATES.map((value) => ({
                          value,
                          title: `${value}×`,
                        }))}
                        disabled={!enabled()}
                        onChange={(value) => rate.set(value as PlaybackRate)}
                        onOpenChange={menuOpen.set}
                      />
                      <PlayerVolume
                        value={volume()}
                        disabled={!enabled()}
                        onChange={volume.set}
                        onCommit={commitVolume}
                        onOpenChange={menuOpen.set}
                      />
                      <CinemaButton
                        testID='player-diagnostics-open'
                        media
                        iconOnly
                        label={t('player.diagnostics.open')}
                        icon={Activity}
                        buttonRef={(ref) => {
                          desktopDiagnosticsEntryRef = ref;
                          diagnosticsFocus.wake();
                        }}
                        onPress={openDiagnostics}
                      />
                      <If when={!!window}>
                        {/* A browser has no host window mode, so the control is absent there. */}
                        <CinemaButton
                          testID='player-fullscreen'
                          media
                          iconOnly
                          label={fullScreen() ? t('player.exitFullscreen') : t('player.fullscreen')}
                          icon={fullScreen() ? Minimize : Maximize}
                          buttonRef={(ref) => {
                            fullScreenRef = ref;
                          }}
                          onPress={fullscreen}
                        />
                      </If>
                    </View>
                  </View>
                </CinemaControls>
              </If>
              <If when={diagnosticsOpen()}>
                <PlayerDiagnosticsOverlay
                  rows={activeDiagnosticRows}
                  region={tv}
                  metrics={diagnosticsOverlayMetrics()}
                  onClose={closeDiagnostics}
                  closeRef={(ref) => {
                    diagnosticsCloseRef = ref;
                    diagnosticsFocus.wake();
                  }}
                />
              </If>
            </View>
            <If when={props.layout.transport && !fullScreen() && compactEpisodes()}>
              <View style={{ paddingTop: space('md') }}>
                {desktopEpisodes(true)}
              </View>
            </If>
            <If when={props.store.warning()}>
              <Notice
                error
                message={props.store.warning()}
                tone={tv || fullScreen() ? 'cinema' : 'page'}
              />
            </If>
          </View>
          <If when={props.layout.transport && !fullScreen() && !compactEpisodes()}>
            <If when={stacked() || railOpen()}>{desktopEpisodes(false)}</If>
          </If>
        </View>
      </Scroll>
      <EpisodePanel
        open={panel()}
        onClose={closePanel}
        cinema={panelCinema()}
        label={t('episode.episodes')}
      >
        <View class='flex-row items-center justify-between'>
          <If
            when={panelCinema()}
            else={
              <UiText role='title' accessibilityLevel={2} testID='player-episodes-panel-title'>
                {t('episode.episodes')}
              </UiText>
            }
          >
            <CinemaText variant='title' headingLevel={2} testID='player-episodes-panel-title'>
              {t('episode.episodes')}
            </CinemaText>
          </If>
          <CinemaButton
            label={t('player.episodePanelClose')}
            icon={X}
            iconOnly
            transport={props.layout.transport}
            quiet={props.layout.transport}
            onPress={closePanel}
          />
        </View>
        {(props.seasonEpisodesRenderer ?? ((episodeProps) => <SeasonEpisodes {...episodeProps} />))(
          {
            cinema: panelCinema(),
            seasons,
            detail: seasonDetail,
            drama: props.drama,
            episode: props.episode,
            target: props.layout.episodesTarget,
            playingIdentity: playingIdentity(),
            resume: props.store.resume,
            onBrowse: cancelSuccessor,
            onSelect: selectEpisode,
            testID: 'focus-entry-episode-panel',
          },
        )}
      </EpisodePanel>
      <EpisodePanel
        open={more()}
        onClose={closeMore}
        cinema={panelCinema()}
        label={t('player.playbackSettings')}
      >
        <View class='flex-row items-center justify-between'>
          <If
            when={panelCinema()}
            else={
              <UiText role='title' accessibilityLevel={2} testID='player-settings-panel-title'>
                {t('player.playbackSettings')}
              </UiText>
            }
          >
            <CinemaText variant='title' headingLevel={2} testID='player-settings-panel-title'>
              {t('player.playbackSettings')}
            </CinemaText>
          </If>
          <CinemaButton
            label={t('player.playbackSettingsClose')}
            icon={X}
            iconOnly
            onPress={closeMore}
          />
        </View>
        <View testID='focus-entry-playback-settings' style={{ gap: space('lg') }}>
          <CinemaSettingRow label={t('player.speedShort')} cinema={panelCinema()}>
            {/* Five rates, all on the row: the panel is already an overlay, so a popup here would be
                  a second overlay a remote has to enter, walk and leave. 清晰度 no longer closes the
                  panel on choice either, so both rows behave the same way. */}
            <CinemaChips
              label={t('player.speed')}
              value={rate()}
              items={PLAYBACK_RATES.map((value) => ({ value, title: `${value}×` }))}
              disabled={!enabled()}
              onChange={(value) => rate.set(value as PlaybackRate)}
            />
          </CinemaSettingRow>
          <CinemaSettingRow label={t('player.quality')} cinema={panelCinema()}>
            <CinemaChips
              label={t('player.quality')}
              value={quality()}
              items={[
                { value: '', title: t('player.qualityAuto') },
                ...qualities().map((value) => ({ value, title: value })),
              ]}
              disabled={!enabled()}
              itemTestID={(value, selected) =>
                selected ? `focus-entry-quality-${value || 'auto'}` : undefined}
              onChange={(value) => {
                quality.set(value);
                // The replacement media rebuilds the chips; the selected chip's focus-entry
                // marker changes, so the host gives it the focus back once the new rows land.
                refresh();
              }}
            />
          </CinemaSettingRow>
          <CinemaSettingRow label={t('player.volume')} cinema={panelCinema()}>
            <CinemaSlider
              label={t('player.volume')}
              compact
              tv={tv}
              value={volume()}
              max={1}
              disabled={!enabled()}
              onChange={volume.set}
              onCommit={commitVolume}
            />
          </CinemaSettingRow>
          <CinemaSettingRow label={t('player.diagnostics.title')} cinema={panelCinema()}>
            <CinemaButton
              testID='player-diagnostics-entry'
              label={t('player.diagnostics.open')}
              buttonRef={(ref) => {
                diagnosticsEntryRef = ref;
                diagnosticsFocus.wake();
              }}
              onPress={openDiagnostics}
            />
          </CinemaSettingRow>
        </View>
      </EpisodePanel>
    </ThemeScope>
  );
}
