import { t } from 'nsh/i18n';
import {
  cleanup,
  colorScheme,
  effect,
  Image,
  type JSX,
  keymap,
  lifecycle,
  PanResponder,
  Scroll,
  signal,
  Text,
  token,
  untracked,
  type VideoRef,
  View,
  type ViewRef,
  type ViewStyle,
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
import { Slider, ThemeScope } from 'nsh-ui';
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
  Gauge,
  List,
  Lock,
  Maximize,
  Minimize,
  MoreHorizontal,
  Pause,
  Play,
  Ratio,
  RotateCw,
  Settings,
  SkipForward,
  X,
  Zap,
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

/**
 * Target-injected mobile player chrome. Shared playback state stays in this file; the mobile
 * target supplies the touch/glass components so shared code never imports target UI modules.
 */
export interface PhonePlayerUi {
  pill: number;
  accentColor: string;
  Glass: (props: {
    radius?: number;
    testID?: string;
    style?: ViewStyle;
    children?: JSX.Element;
  }) => JSX.Element;
  GlassButton: (props: {
    icon: string;
    label: string;
    onPress: () => void;
    testID?: string;
    selected?: boolean;
  }) => JSX.Element;
  Text: (props: {
    role?:
      | 'brand'
      | 'display'
      | 'page'
      | 'section'
      | 'title'
      | 'body'
      | 'meta'
      | 'caption'
      | 'numeric'
      | 'metric';
    tone?: 'ink' | 'muted' | 'accent' | 'onAccent' | 'onMedia' | 'onMediaMuted' | 'mediaInk';
    weight?: 'regular' | 'medium' | 'semibold' | 'bold';
    lines?: number;
    align?: 'start' | 'center' | 'end';
    testID?: string;
    class?: string;
    children?: JSX.Element;
  }) => JSX.Element;
  Sheet: (props: {
    open: boolean;
    tone?: 'page' | 'cinema';
    onOpenChange: (open: boolean) => void;
    title?: string;
    subtitle?: string;
    closeLabel: string;
    testID?: string;
    children?: JSX.Element;
  }) => JSX.Element;
  Segmented: (props: {
    options: readonly { value: string; label: string; testID?: string; disabled?: boolean }[];
    value: string;
    onChange: (value: string) => void;
    accessibilityLabel: string;
    tone?: 'page' | 'cinema';
    testID?: string;
  }) => JSX.Element;
  SwitchRow: (props: {
    label: string;
    description?: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    divided?: boolean;
    disabled?: boolean;
    tone?: 'page' | 'cinema';
    testID?: string;
  }) => JSX.Element;
  EpisodeButton: (props: {
    index: number;
    label: string;
    selected?: boolean;
    disabled?: boolean;
    testID?: string;
    onPress: () => void;
  }) => JSX.Element;
  Control: (props: {
    icon: string;
    label: string;
    accessibilityLabel: string;
    testID?: string;
    selected?: boolean;
    onPress: () => void;
  }) => JSX.Element;
  SpeedChip: (props: {
    label: string;
    selected: boolean;
    testID: string;
    tone?: 'glass' | 'range';
    onPress: () => void;
  }) => JSX.Element;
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
  /** Mobile chrome injected by the mobile player entry; absent for desktop/TV. */
  phoneUi?: PhonePlayerUi;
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
  // Phone touch presentation: controls visibility, lock, speed, aspect and gesture state.
  const phoneControls = signal(true);
  const phoneLocked = signal(false);
  const phoneSpeedOpen = signal(false);
  const phoneRate = signal(
    Math.max(0.5, Math.min(3, Number(props.store.settings.defaultRate()) || 1)),
  );
  const phoneAspect = signal<'original' | 'cover' | 'stretch'>(
    props.store.settings.defaultAspect(),
  );
  const phoneHolding = signal(false);
  const phoneScrub = signal<number | undefined>(undefined);
  const phoneFlash = signal<'play' | 'pause' | undefined>(undefined);
  const phoneNotice = signal<string | undefined>(undefined);
  const phoneLandscape = signal(false);
  const phoneRangePage = signal(0);
  const phoneEpisodeGridWidth = signal(0);
  let phoneHoldTimer: ReturnType<typeof setTimeout> | undefined;
  let phoneNoticeTimer: ReturnType<typeof setTimeout> | undefined;
  let phoneFlashTimer: ReturnType<typeof setTimeout> | undefined;
  let phoneTapTimer: ReturnType<typeof setTimeout> | undefined;
  let phoneLastTap = 0;
  const phoneAspectShort = () =>
    phoneAspect() === 'original'
      ? t('mobile.player.aspectShort.original')
      : phoneAspect() === 'stretch'
      ? t('mobile.player.aspectShort.stretch')
      : t('mobile.player.aspectShort.cover');
  const phoneFit = (): 'contain' | 'cover' | 'fill' =>
    phoneAspect() === 'original' ? 'contain' : phoneAspect() === 'stretch' ? 'fill' : 'cover';
  const phoneEffectiveRate = () => (phoneHolding() ? 2 : phoneRate());
  const phoneRateLabel = (value = phoneRate()) => {
    if (value === 1) return '1.0×';
    return value % 0.1 === 0 ? `${value.toFixed(1)}×` : `${value.toFixed(2)}×`;
  };
  const setPhoneRate = (value: number, persist = false) => {
    const next = Math.min(3, Math.max(0.5, Math.round(value * 100) / 100));
    phoneRate.set(next);
    if (persist && PLAYBACK_RATES.includes(String(next) as PlaybackRate)) {
      props.store.settings.setDefaultRate(String(next) as PlaybackRate);
    }
  };
  const showPhoneNotice = (message: string) => {
    phoneNotice.set(message);
    if (phoneNoticeTimer !== undefined) clearTimeout(phoneNoticeTimer);
    phoneNoticeTimer = setTimeout(() => {
      phoneNoticeTimer = undefined;
      phoneNotice.set(undefined);
    }, 1800);
  };
  const flashPhone = (kind: 'play' | 'pause') => {
    phoneFlash.set(kind);
    if (phoneFlashTimer !== undefined) clearTimeout(phoneFlashTimer);
    phoneFlashTimer = setTimeout(() => {
      phoneFlashTimer = undefined;
      phoneFlash.set(undefined);
    }, 520);
  };
  const setPhoneAspect = (value: 'original' | 'cover' | 'stretch') => {
    phoneAspect.set(value);
  };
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
  const gutter = () => props.layout.phone ? 0 : playerGutter(playerWidth());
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
  const stacked = () =>
    props.layout.phone === true || stackedPlayer(playerWidth()) || compactEpisodes();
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
      : props.layout.phone
      ? Math.max(0, windowSize().height - space('md') * 4)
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
    if (props.layout.phone) {
      if (phoneSpeedOpen()) {
        phoneSpeedOpen.set(false);
        return;
      }
      if (phoneLocked()) {
        phoneLocked.set(false);
        showPhoneNotice(t('mobile.player.unlocked'));
        return;
      }
    }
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
          target: props.layout.episodesTarget,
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
    if (phoneHoldTimer !== undefined) clearTimeout(phoneHoldTimer);
    if (phoneNoticeTimer !== undefined) clearTimeout(phoneNoticeTimer);
    if (phoneFlashTimer !== undefined) clearTimeout(phoneFlashTimer);
    if (phoneTapTimer !== undefined) clearTimeout(phoneTapTimer);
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

  const mediaElements = () => (
    <Each of={media() ? [media()!] : []} key={(value) => value.revision}>
      {(value) => (
        <MediaRenderer
          representation={value()}
          paused={paused() || !playbackAllowed() || !!error()}
          audioSession={props.layout.episodesTarget === 'desktop'
            ? 'playback'
            : 'default'}
          volume={volume()}
          rate={phoneEffectiveRate()}
          fit={props.layout.phone ? phoneFit() : undefined}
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
  );
  const stageStatusOverlay = (phone = false) => (
    <If when={preparing() || buffering() || error() || completed()}>
      <View
        class={phone
          ? 'absolute items-center justify-center'
          : 'absolute inset-0 items-center justify-center bg-cinema/70 p-6'}
        // Own the frame's radius here: on Web a backdrop-filter layer escapes the
        // parent's rounded clip and would show square corners over the picture.
        style={phone
          ? {
            left: 20,
            right: 20,
            top: windowSize().width > windowSize().height ? 58 : 132,
            padding: windowSize().width > windowSize().height ? 10 : 18,
            borderRadius: 24,
            backgroundColor: 'rgba(8,6,5,0.72)',
            backdropFilter: 'blur(24px) saturate(175%)',
            zIndex: 5,
          }
          : {
            backdropFilter: cinemaBackdropFilter,
            ...mediaCornerRadius(),
          }}
      >
        <View
          class='items-center w-full'
          style={{
            gap: phone
              ? windowSize().width > windowSize().height
                ? 4
                : space('sm')
              : space('lg'),
            maxWidth: overlayMeasure,
          }}
        >
          <If when={error()}>
            <If when={windowSize().width <= windowSize().height}>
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
            </If>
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
  );

  if (props.layout.phone && props.phoneUi) {
    const ui = props.phoneUi;
    const Glass = ui.Glass;
    const GlassButton = ui.GlassButton;
    const MText = ui.Text;
    const Sheet = ui.Sheet;
    const Segmented = ui.Segmented;
    const SwitchRow = ui.SwitchRow;
    const EpisodeButton = ui.EpisodeButton;
    const Control = ui.Control;
    const SpeedChip = ui.SpeedChip;
    let active = false;
    let mode: '' | 'hold' | 'swipe' = '';
    let moved = false;
    let lastX = 0;
    let scrub = 0;
    const prevEpisode = () => {
      const list = props.drama.episodes ?? [];
      const index = list.findIndex(
        (episode) =>
          episode.video_id === props.episode.video_id
          && providerId(episode) === providerId(props.episode),
      );
      for (let i = index - 1; i >= 0; i--) if (!list[i].locked) return list[i];
      return undefined;
    };
    const openPhoneEpisodes = () => {
      const index = phoneEpisodes().findIndex(
        (episode) =>
          episode.video_id === props.episode.video_id
          && providerId(episode) === providerId(props.episode),
      );
      phoneRangePage.set(index >= 0 ? Math.floor(index / 30) : 0);
      panel.set(true);
    };
    const gesture = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (_event, g) => {
        active = true;
        mode = '';
        moved = false;
        lastX = g.x0;
        scrub = position();
        if (phoneHoldTimer !== undefined) clearTimeout(phoneHoldTimer);
        phoneHoldTimer = setTimeout(() => {
          phoneHoldTimer = undefined;
          if (!active || moved || mode || phoneLocked() || !enabled()) return;
          mode = 'hold';
          phoneHolding.set(true);
          phoneScrub.set(position());
          scrub = position();
        }, 420);
      },
      onPanResponderMove: (_event, g) => {
        if (!active) return;
        if (mode === 'hold') {
          const dx = g.moveX - lastX;
          lastX = g.moveX;
          const span = Math.max(240, windowSize().width);
          const total = duration() || 130;
          scrub = Math.min(total, Math.max(0, scrub + dx * (total / span)));
          phoneScrub.set(scrub);
          return;
        }
        if (!mode) {
          if (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8) {
            moved = true;
            if (phoneHoldTimer !== undefined) {
              clearTimeout(phoneHoldTimer);
              phoneHoldTimer = undefined;
            }
          }
          if (Math.abs(g.dy) > 14 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2) mode = 'swipe';
        }
      },
      onPanResponderRelease: (_event, g) => {
        if (!active) return;
        active = false;
        if (phoneHoldTimer !== undefined) {
          clearTimeout(phoneHoldTimer);
          phoneHoldTimer = undefined;
        }
        const releaseMode = mode;
        mode = '';
        if (releaseMode === 'hold') {
          const target = phoneScrub();
          phoneHolding.set(false);
          phoneScrub.set(undefined);
          if (Math.abs(g.dx) > 6 && target !== undefined) seek(target);
          return;
        }
        if (releaseMode === 'swipe') {
          if (g.dy < -64) {
            const episode = next();
            if (episode) startEpisode(props.drama, episode);
            else showPhoneNotice(t('mobile.player.lastEpisode'));
          } else if (g.dy > 64) {
            const episode = prevEpisode();
            if (episode) startEpisode(props.drama, episode);
            else showPhoneNotice(t('mobile.player.firstEpisode'));
          }
          return;
        }
        if (moved) return;
        const now = Date.now();
        if (now - phoneLastTap < 300) {
          phoneLastTap = 0;
          if (phoneTapTimer !== undefined) {
            clearTimeout(phoneTapTimer);
            phoneTapTimer = undefined;
          }
          toggle();
          flashPhone(paused() ? 'pause' : 'play');
        } else {
          phoneLastTap = now;
          if (phoneTapTimer !== undefined) clearTimeout(phoneTapTimer);
          phoneTapTimer = setTimeout(() => {
            phoneTapTimer = undefined;
            phoneControls.update((value) => !value);
          }, 230);
        }
      },
      onPanResponderTerminate: () => {
        active = false;
        mode = '';
        if (phoneHoldTimer !== undefined) {
          clearTimeout(phoneHoldTimer);
          phoneHoldTimer = undefined;
        }
        phoneHolding.set(false);
        phoneScrub.set(undefined);
      },
      onPanResponderTerminationRequest: () => false,
    });

    const phoneEpisodes = () => (seasonDetail.drama() ?? props.drama).episodes ?? [];
    const phoneRangeCount = () => Math.max(1, Math.ceil(phoneEpisodes().length / 30));
    const phonePage = () => Math.min(phoneRangePage(), phoneRangeCount() - 1);
    const phoneRangeEpisodes = () => phoneEpisodes().slice(phonePage() * 30, phonePage() * 30 + 30);
    const phoneCurrent = (episode: Episode) =>
      episode.video_id === props.episode.video_id
      && providerId(episode) === providerId(props.episode);
    const land = () => phoneLandscape() || windowSize().width > windowSize().height;
    const rotated = () => phoneLandscape() && windowSize().width < windowSize().height;
    const chrome = () =>
      phoneControls() && !phoneLocked() && !panel() && !more() && !phoneSpeedOpen();
    const totalEpisodes = () =>
      props.drama.episode_count ?? props.drama.episodes?.length
        ?? seasonDetail.drama()?.episodes?.length;
    const episodeSubtitle = () => {
      const total = totalEpisodes();
      return total
        ? t('mobile.player.episodeTitle', { episode: props.episode.index, total })
        : t('episode.label', { episode: props.episode.index });
    };
    const chromeStyle = () => ({
      opacity: chrome() ? 1 : 0,
      pointerEvents: chrome() ? 'auto' as const : 'none' as const,
      transitionProperty: 'opacity, transform',
      transitionDuration: 180,
      transitionTimingFunction: 'ease' as const,
    });
    const topStyle = () => ({
      position: 'absolute' as const,
      top: 14,
      left: land() ? 18 : 14,
      right: land() ? 18 : 14,
      zIndex: 6,
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 8,
      transform: `translateY(${chrome() ? 0 : -8}px)`,
      ...chromeStyle(),
    });
    const bottomStyle = () => ({
      position: 'absolute' as const,
      left: land() ? 18 : 10,
      right: land() ? 18 : 10,
      bottom: land() ? 12 : 30,
      zIndex: 6,
      paddingLeft: land() ? 16 : 14,
      paddingRight: land() ? 16 : 14,
      paddingTop: land() ? 9 : 10,
      paddingBottom: land() ? 10 : 12,
      gap: 2,
      transform: `translateY(${chrome() ? 0 : 10}px)`,
      ...chromeStyle(),
    });
    return (
      <ThemeScope
        appearance='dark'
        testID='player'
        class='flex-1 overflow-hidden'
        style={{ backgroundColor: '#080605' }}
      >
        <View
          style={rotated()
            ? {
              position: 'absolute',
              width: windowSize().height,
              height: windowSize().width,
              left: (windowSize().width - windowSize().height) / 2,
              top: (windowSize().height - windowSize().width) / 2,
              transform: 'rotate(90deg)',
            }
            : { flex: 1 }}
        >
          <View
            testID='player-phone-stage'
            class='relative flex-1 overflow-hidden'
            style={{ backgroundColor: '#080605' }}
          >
            <If when={!!poster()}>
              <Image
                src={poster()}
                accessibilityElementsHidden
                class='absolute inset-0 w-full h-full'
                style={{ objectFit: 'cover', objectPosition: 'center 26%' }}
              />
            </If>
            <View class='absolute inset-0' style={{ opacity: media() ? 1 : 0 }}>
              {mediaElements()}
            </View>
            <View
              accessibilityElementsHidden
              class='absolute inset-0'
              style={{
                pointerEvents: 'none',
                backgroundImage: land()
                  ? 'linear-gradient(180deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.12) 26%, rgba(0,0,0,0) 46%, rgba(0,0,0,0) 58%, rgba(0,0,0,0.72) 100%)'
                  : 'linear-gradient(180deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.16) 18%, rgba(0,0,0,0) 34%, rgba(0,0,0,0) 56%, rgba(0,0,0,0.68) 88%, rgba(0,0,0,0.86) 100%)',
              }}
            />
            <View
              testID='player-gesture'
              class='absolute inset-0'
              style={{ zIndex: 1 }}
              {...gesture.panHandlers}
            />
            <View
              class='absolute inset-0'
              style={{ zIndex: 5, pointerEvents: 'box-none' }}
            >
              {stageStatusOverlay(true)}
            </View>

            {/* Top floating glass controls: back, title, rotate and more. */}
            <View testID='player-phone-top' style={topStyle()}>
              <GlassButton
                icon={ChevronLeft}
                label={props.store.backLabel()}
                testID='player-back'
                onPress={leave}
              />
              <View class='flex-1 min-w-0' style={{ gap: 1, paddingLeft: 2 }}>
                <View
                  style={land()
                    ? { flexDirection: 'row', alignItems: 'baseline', gap: 10 }
                    : undefined}
                >
                  <MText role='title' tone='onMedia' lines={1}>
                    {dramaTitle(props.drama.title)}
                  </MText>
                  <MText role='caption' tone='onMediaMuted' lines={1}>
                    {episodeSubtitle()}
                  </MText>
                </View>
              </View>
              <GlassButton
                icon={RotateCw}
                label={land() ? t('mobile.player.rotateBack') : t('mobile.player.rotate')}
                testID='player-rotate'
                onPress={() => phoneLandscape.update((value) => !value)}
              />
              <GlassButton
                icon={MoreHorizontal}
                label={t('player.more')}
                testID='player-more'
                onPress={() => {
                  diagnosticsOpen.set(false);
                  more.set(true);
                }}
              />
            </View>

            {/* Long-press 2x pill and the horizontal scrub preview. */}
            <View
              testID='player-hold-pill'
              style={{
                position: 'absolute',
                top: 62,
                left: 0,
                right: 0,
                alignItems: 'center',
                zIndex: 7,
                pointerEvents: 'none',
                opacity: phoneHolding() ? 1 : 0,
                transform: `translateY(${phoneHolding() ? 0 : -6}px)`,
                transitionProperty: 'opacity, transform',
                transitionDuration: 160,
              }}
            >
              <Glass
                radius={ui.pill}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                }}
              >
                <Icon icon={Zap} size={15} class='text-cinema-foreground' />
                <MText role='caption' tone='onMedia' weight='bold'>
                  {t('mobile.player.holdHint')}
                </MText>
              </Glass>
            </View>
            <View
              testID='player-scrub'
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                right: 0,
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 7,
                pointerEvents: 'none',
                opacity: phoneHolding() && phoneScrub() !== undefined ? 1 : 0,
              }}
            >
              <Glass
                radius={20}
                style={{ paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center', gap: 2 }}
              >
                <Text
                  style={{
                    fontSize: 24,
                    fontWeight: 700,
                    lineHeight: 27,
                    color: '#FFFFFF',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {timeLabel(phoneScrub() ?? position())}
                </Text>
                <MText role='caption' tone='onMediaMuted'>
                  {t('mobile.player.releaseScrub')}
                </MText>
              </Glass>
            </View>

            {/* Bottom glass control panel: seek rail, times, five touch controls. */}
            <Glass
              testID='player-phone-bottom'
              radius={land() ? 24 : 28}
              style={bottomStyle()}
            >
              <Slider
                testID='player-timeline'
                accessibilityLabel={t('player.progress')}
                value={preview() ?? position()}
                min={0}
                max={Math.max(1, duration())}
                step={1}
                bubble='auto'
                formatValue={(value) => timeLabel(value)}
                bubbleStyle={{
                  backgroundColor: 'rgba(46,33,27,0.82)',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.16)',
                  borderRadius: 10,
                }}
                disabled={!enabled()}
                onChange={({ value }) => {
                  if (typeof value !== 'number') return;
                  cancelSuccessor();
                  preview.set(value);
                  interaction.update((current) => current + 1);
                }}
                onChangeEnd={({ value }) => {
                  if (typeof value === 'number') {
                    preview.set(undefined);
                    seek(value);
                  }
                }}
                class='w-full'
                style={{ height: 24 }}
                trackStyle={{
                  height: 4,
                  borderRadius: 9999,
                  backgroundColor: 'rgba(255,255,255,0.24)',
                }}
                rangeStyle={{
                  borderRadius: 9999,
                  backgroundColor: ui.accentColor,
                }}
                thumbClass='shadow-none'
                thumbStyle={{
                  width: 16,
                  height: 16,
                  borderWidth: 0,
                  backgroundColor: '#FFFFFF',
                  boxShadow: [{ x: 0, y: 2, blur: 8, color: 'rgba(0,0,0,0.45)' }],
                }}
              />
              <View
                class='flex-row items-center justify-between'
                style={{ paddingHorizontal: 2, marginTop: 1 }}
              >
                <Text
                  testID='player-time-current'
                  style={{
                    fontSize: 12,
                    lineHeight: 16,
                    fontWeight: 500,
                    color: 'rgba(255,255,255,0.78)',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {timeLabel(preview() ?? position())}
                </Text>
                <Text
                  style={{
                    fontSize: 12,
                    lineHeight: 16,
                    fontWeight: 500,
                    color: 'rgba(255,255,255,0.78)',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {timeLabel(duration() > 0 ? duration() : undefined)}
                </Text>
              </View>
              <View
                class='flex-row items-center justify-between'
                style={{
                  marginTop: 6,
                  width: '100%',
                  alignSelf: 'center',
                  maxWidth: land() ? 540 : undefined,
                }}
              >
                <Control
                  icon={List}
                  label={t('episode.episodes')}
                  accessibilityLabel={t('episode.episodes')}
                  testID='player-episodes'
                  onPress={openPhoneEpisodes}
                />
                <Control
                  icon={Gauge}
                  label={phoneRateLabel()}
                  accessibilityLabel={t('player.speedShort')}
                  testID='player-speed'
                  selected={phoneSpeedOpen()}
                  onPress={() => phoneSpeedOpen.set(true)}
                />
                <View
                  testID='player-toggle'
                  role='button'
                  accessibilityLabel={playPauseLabel()}
                  onPress={() => {
                    toggle();
                    flashPhone(paused() ? 'pause' : 'play');
                  }}
                  class='items-center justify-center rounded-full'
                  style={{
                    width: 52,
                    height: 52,
                    backgroundColor: '#FFFFFF',
                    boxShadow: [
                      { x: 0, y: 10, blur: 26, color: 'rgba(0,0,0,0.38)' },
                      { x: 0, y: 1, blur: 0, inset: true, color: 'rgba(255,255,255,0.9)' },
                    ],
                  }}
                >
                  <Icon
                    icon={paused() || !enabled() ? Play : Pause}
                    size={23}
                    class='text-cinema'
                  />
                </View>
                <Control
                  icon={Ratio}
                  label={phoneAspectShort()}
                  accessibilityLabel={t('mobile.player.aspect')}
                  testID='player-aspect'
                  onPress={() => {
                    const nextAspect = phoneAspect() === 'cover'
                      ? 'stretch'
                      : phoneAspect() === 'stretch'
                      ? 'original'
                      : 'cover';
                    setPhoneAspect(nextAspect);
                    showPhoneNotice(
                      t(
                        nextAspect === 'original'
                          ? 'mobile.player.aspect.original'
                          : nextAspect === 'stretch'
                          ? 'mobile.player.aspect.stretch'
                          : 'mobile.player.aspect.cover',
                      ),
                    );
                  }}
                />
                <Control
                  icon={Lock}
                  label={t('mobile.player.lock')}
                  accessibilityLabel={t('mobile.player.lock')}
                  testID='player-lock'
                  onPress={() => {
                    phoneControls.set(true);
                    phoneLocked.set(true);
                  }}
                />
              </View>
            </Glass>

            {/* Center play/pause flash from double-tap. */}
            <If when={!!phoneFlash()}>
              <View
                testID='player-flash'
                class='absolute items-center justify-center'
                style={{
                  top: '50%',
                  left: '50%',
                  width: 64,
                  height: 64,
                  marginTop: -32,
                  marginLeft: -32,
                  borderRadius: 9999,
                  backgroundColor: 'rgba(18,13,11,0.5)',
                  backdropFilter: 'blur(14px) saturate(160%)',
                  zIndex: 7,
                  pointerEvents: 'none',
                }}
              >
                <Icon
                  icon={phoneFlash() === 'play' ? Play : Pause}
                  size={28}
                  class='text-cinema-foreground'
                />
              </View>
            </If>

            {/* Boundary and aspect notifications. */}
            <If when={!!phoneNotice()}>
              <View
                testID='player-notice'
                style={{
                  position: 'absolute',
                  top: 66,
                  left: 0,
                  right: 0,
                  alignItems: 'center',
                  zIndex: 8,
                  pointerEvents: 'none',
                }}
              >
                <Glass
                  radius={ui.pill}
                  style={{ paddingHorizontal: 14, paddingVertical: 8 }}
                >
                  <MText role='caption' tone='onMedia' weight='bold'>
                    {phoneNotice() ?? ''}
                  </MText>
                </Glass>
              </View>
            </If>

            {/* Lock overlay: tapping anywhere unlocks the touch layer. */}
            <If when={phoneLocked()}>
              <View
                testID='player-unlock'
                role='button'
                accessibilityLabel={t('mobile.player.unlocked')}
                onPress={() => {
                  phoneLocked.set(false);
                  showPhoneNotice(t('mobile.player.unlocked'));
                }}
                class='absolute inset-0 items-center justify-center'
                style={{ zIndex: 9, backgroundColor: 'rgba(0,0,0,0.12)' }}
              >
                <Glass
                  radius={ui.pill}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingHorizontal: 18,
                    paddingVertical: 11,
                  }}
                >
                  <Icon icon={Lock} size={17} class='text-cinema-foreground' />
                  <MText role='meta' tone='onMedia' weight='bold'>
                    {t('mobile.player.lockedHint')}
                  </MText>
                </Glass>
              </View>
            </If>

            <Sheet
              open={panel()}
              tone='cinema'
              onOpenChange={(open) => {
                if (open) openPhoneEpisodes();
                else closePanel();
              }}
              title={t('episode.episodes')}
              subtitle={t('mobile.player.episodesSub', {
                title: dramaTitle(props.drama.title),
                total: totalEpisodes() ?? 0,
              })}
              closeLabel={t('player.episodePanelClose')}
              testID='player-episodes-sheet'
            >
              <If when={seasonDetail.loading()}>
                <Notice message={t('episode.loading')} />
              </If>
              <If when={!!seasonDetail.error()}>
                <Notice error message={seasonDetail.error() ?? ''} retry={seasonDetail.retry} />
              </If>
              <If when={phoneRangeCount() > 1}>
                <View style={{ gap: 8 }}>
                  <MText role='caption' tone='onMediaMuted'>
                    {t('mobile.player.rangeLabel')}
                  </MText>
                  <View class='flex-row flex-wrap' style={{ gap: 8 }}>
                    <Each
                      of={Array.from({ length: phoneRangeCount() }, (_, index) => index)}
                      key={(index) => index}
                    >
                      {(index) => (
                        <SpeedChip
                          label={`${index() * 30 + 1}-${
                            Math.min(index() * 30 + 30, phoneEpisodes().length)
                          }`}
                          selected={phonePage() === index()}
                          testID={`player-range-${index()}`}
                          onPress={() => phoneRangePage.set(index())}
                        />
                      )}
                    </Each>
                  </View>
                </View>
              </If>
              <If when={phoneEpisodes().length > 0}>
                <View
                  class='flex-row flex-wrap'
                  style={{ rowGap: 8, columnGap: 8 }}
                  onLayout={({ bounds }) => {
                    if (bounds.size.width > 0) phoneEpisodeGridWidth.set(bounds.size.width);
                  }}
                >
                  <Each
                    of={phoneRangeEpisodes()}
                    key={(episode) => `${providerId(episode)}:${episode.video_id}`}
                  >
                    {(episode) => (
                      <View
                        style={{
                          width: phoneEpisodeGridWidth() > 0
                            ? Math.floor((phoneEpisodeGridWidth() - 32) / 5)
                            : 56,
                        }}
                      >
                        <EpisodeButton
                          index={episode().index}
                          label={episode().locked
                            ? t('episode.labelLocked', { episode: episode().index })
                            : t('episode.label', { episode: episode().index })}
                          selected={phoneCurrent(episode())}
                          disabled={episode().locked}
                          testID={`player-episode-${episode().video_id}`}
                          onPress={() =>
                            selectEpisode(seasonDetail.drama() ?? props.drama, episode())}
                        />
                      </View>
                    )}
                  </Each>
                </View>
              </If>
            </Sheet>

            <Sheet
              open={more()}
              tone='cinema'
              onOpenChange={(open) => {
                if (open) more.set(true);
                else closeMore();
              }}
              title={t('player.more')}
              subtitle={t('mobile.player.moreSub')}
              closeLabel={t('player.playbackSettingsClose')}
              testID='player-more-sheet'
            >
              <View style={{ gap: 10 }}>
                <MText role='body' weight='semibold' tone='onMedia'>
                  {t('mobile.player.aspectRatio')}
                </MText>
                <Segmented
                  tone='cinema'
                  accessibilityLabel={t('mobile.player.aspectRatio')}
                  testID='player-aspect-options'
                  value={phoneAspect()}
                  onChange={(value) =>
                    setPhoneAspect(
                      value === 'original' || value === 'stretch' ? value : 'cover',
                    )}
                  options={[
                    {
                      value: 'original',
                      label: t('mobile.player.aspect.original'),
                      testID: 'player-aspect-original',
                    },
                    {
                      value: 'cover',
                      label: t('mobile.player.aspect.cover'),
                      testID: 'player-aspect-cover',
                    },
                    {
                      value: 'stretch',
                      label: t('mobile.player.aspect.stretch'),
                      testID: 'player-aspect-stretch',
                    },
                  ]}
                />
                <MText role='caption' tone='onMediaMuted'>
                  {t('mobile.player.aspectHint')}
                </MText>
              </View>
              <SwitchRow
                tone='cinema'
                label={t('mobile.settings.autoplayNext')}
                checked={props.store.settings.autoplayNext()}
                disabled={!enabled()}
                onChange={props.store.settings.setAutoplayNext}
                testID='player-autoplay-next'
              />
              <SwitchRow
                tone='cinema'
                divided
                label={t('mobile.settings.autoplayNextSeason')}
                checked={props.store.settings.autoplayNextSeason()}
                disabled={!enabled()}
                onChange={props.store.settings.setAutoplayNextSeason}
                testID='player-autoplay-season'
              />
              <MText role='caption' tone='onMediaMuted'>
                {t('mobile.player.moreHint')}
              </MText>
            </Sheet>

            {/* Floating glass speed card (0.5x-3.0x). */}
            <If when={phoneSpeedOpen()}>
              <View
                testID='player-speed-card'
                class='absolute inset-0 items-center justify-center'
                style={{ zIndex: 86, backgroundColor: 'rgba(8,6,5,0.3)' }}
              >
                <View
                  testID='player-speed-scrim'
                  role='button'
                  accessibilityLabel={t('mobile.player.closeSpeed')}
                  onPress={() => phoneSpeedOpen.set(false)}
                  class='absolute inset-0'
                />
                <Glass
                  radius={28}
                  style={{ width: 300, paddingHorizontal: 20, paddingVertical: 16, gap: 4 }}
                >
                  <View class='flex-row items-center justify-between'>
                    <MText role='meta' tone='onMediaMuted' weight='semibold'>
                      {t('mobile.player.speedTitle')}
                    </MText>
                    <GlassButton
                      icon={X}
                      label={t('mobile.player.closeSpeed')}
                      testID='player-speed-close'
                      onPress={() => phoneSpeedOpen.set(false)}
                    />
                  </View>
                  <View
                    class='flex-row items-baseline justify-center'
                    style={{ gap: 3, marginBottom: 6 }}
                  >
                    <Text
                      testID='player-speed-value'
                      style={{
                        fontSize: 44,
                        fontWeight: 700,
                        lineHeight: 48,
                        color: '#FFFFFF',
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {phoneRate().toFixed(1)}
                    </Text>
                    <Text style={{ fontSize: 17, fontWeight: 600, color: 'rgba(255,255,255,0.7)' }}>
                      ×
                    </Text>
                  </View>
                  <Slider
                    testID='player-speed-slider'
                    accessibilityLabel={t('mobile.player.speedTitle')}
                    value={phoneRate()}
                    min={0.5}
                    max={3}
                    step={0.05}
                    bubble='none'
                    onChange={({ value }) => {
                      if (typeof value === 'number') setPhoneRate(value);
                    }}
                    onChangeEnd={({ value }) => {
                      if (typeof value === 'number') setPhoneRate(value, true);
                    }}
                    class='w-full'
                    style={{ height: 28 }}
                    trackStyle={{
                      height: 4,
                      borderRadius: 9999,
                      backgroundColor: 'rgba(255,255,255,0.24)',
                    }}
                    rangeStyle={{
                      borderRadius: 9999,
                      backgroundColor: ui.accentColor,
                    }}
                    thumbClass='shadow-none'
                    thumbStyle={{
                      width: 20,
                      height: 20,
                      borderWidth: 0,
                      backgroundColor: '#FFFFFF',
                      boxShadow: [{ x: 0, y: 2, blur: 8, color: 'rgba(0,0,0,0.4)' }],
                    }}
                  />
                  <View class='flex-row items-center justify-between'>
                    <MText role='caption' tone='onMediaMuted'>0.5×</MText>
                    <MText role='caption' tone='onMediaMuted'>3.0×</MText>
                  </View>
                  <View class='flex-row' style={{ gap: 4, marginTop: 8 }}>
                    <Each of={[0.75, 1, 1.25, 1.5, 2]} key={(value) => value}>
                      {(value) => (
                        <SpeedChip
                          label={value() === 1 ? '1.0×' : `${value()}×`}
                          selected={Math.abs(phoneRate() - value()) < 0.001}
                          testID={`player-speed-${value()}`}
                          onPress={() => setPhoneRate(value(), true)}
                        />
                      )}
                    </Each>
                  </View>
                  <MText
                    role='caption'
                    tone='onMediaMuted'
                    align='center'
                    class='mt-3'
                  >
                    {t('mobile.player.speedHint')}
                  </MText>
                </Glass>
              </View>
            </If>
          </View>
        </View>
      </ThemeScope>
    );
  }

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
                <View
                  class='absolute inset-0'
                  style={{ maskImage: props.layout.phone ? undefined : pictureMask() }}
                >
                  {mediaElements()}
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
                  {stageStatusOverlay()}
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
