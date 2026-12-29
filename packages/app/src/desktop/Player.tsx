import {
  CinemaButton,
  CinemaControls,
  CinemaMenu,
  CinemaSlider,
  CinemaStageAction,
  EpisodePanel,
  Notice,
} from '../../../ui/src/desktop';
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
  View,
  type ViewRef,
  windowSize,
} from 'nsh';
import { Icon } from 'nsh-icon';
import { type Drama, type Episode } from '../../../core-client/src/index';
import { type Store } from '../store';
import type { PlayerWindow } from '../shared/player-window';
import { createPersonalRowFocus } from '../business-row';
import { windowFocused } from '../window-visibility';
import { playbackDiagnosticRows } from '../playback-diagnostics';
import { actorName, dramaTitle } from '../content-labels';
import { playbackTime as timeLabel } from '../format';
import { PLAYBACK_RATES } from '../settings';
import { ThemeScope } from 'nsh-ui';
import {
  border,
  cinemaBackdropFilter,
  CinemaStage,
  CinemaText,
  controlMetrics,
  radius,
  safeFrameInsets,
  space,
  UiText,
  useErrorToast,
} from '../../../ui/src/index';
import { SeasonEpisodes } from './SeasonEpisodes';
import { playerEpisodeColumns } from './season-episode-layout';
import { PlayerActions } from './PlayerActions';
import { PlayerEpisodeRail } from './PlayerEpisodeRail';
import { PlayerVolume } from './PlayerVolume';
import { pictureEdgeMask, playerEpisodeLabelWidth } from '../pages/player/layout';
import {
  fullScreenPictureHeight,
  playerGutter,
  playerRailWidth,
  stackedPictureHeight,
  stackedPlayer,
  theatrePictureHeight,
} from './player-layout';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Maximize,
  Minimize,
  Pause,
  Play,
  SkipForward,
  X,
} from 'nsh-icon-lucide';
import { failureMarkSide, type MediaViewProps, overlayMeasure } from '../pages/player/media';
import { createPlaybackSession } from '../shared/player/session';
import { PlayerMedia } from '../pages/player/PlayerMedia';
import { PlayerDiagnosticsOverlay } from '../pages/player/PlayerDiagnosticsOverlay';
import { createPlayerWindow } from './player-window';
import { desktopPlaybackCapabilities } from './playback-capabilities';
import { desktopSidebarWidth } from './ContentColumn';

/** Desktop owns its window, pointer/keyboard chrome, rail and overlays. */
export function Player(props: {
  drama: Drama;
  episode: Episode;
  store: Store;
  active?: boolean;
  window?: PlayerWindow;
  backgroundPlaybackAvailable?: boolean;
  backgroundContinuation?: boolean;
  mediaRenderer?: (props: MediaViewProps) => JSX.Element;
}) {
  const active = () => props.active !== false;
  const dark = () => colorScheme() === 'dark';
  let disposed = false;
  let leaving = false;
  const window = props.window ?? createPlayerWindow();
  const playback = createPlaybackSession({
    get drama() {
      return props.drama;
    },
    get episode() {
      return props.episode;
    },
    store: props.store,
    active,
    backgroundContinuation: props.backgroundContinuation,
    windowState: window?.state,
    backgroundPlaybackAvailable: props.backgroundPlaybackAvailable
      ?? desktopPlaybackCapabilities.backgroundPlayback,
    onPlay: (drama, episode, backgroundContinuation) => {
      leaving = true;
      diagnosticsFocus.clear();
      props.store.nav.replace({ name: 'player', drama, episode, backgroundContinuation });
    },
    onFailure: (stage) => {
      layer.set('controls');
      if (stage === 'media') {
        panel.set(false);
        diagnosticsOpen.set(false);
      }
    },
    onEnd: () => layer.set('controls'),
  });
  const {
    seasons,
    seasonDetail,
    media,
    pictureAspect,
    preparing,
    loaded,
    paused,
    completed,
    position,
    duration,
    error,
    buffering,
    quality,
    qualities,
    volume,
    enabled,
    playingIdentity,
    cancelSuccessor,
    next,
    nextEpisode,
    nextSeason,
    commitVolume,
  } = playback;
  const rate = () => String(playback.rate());
  const seekStep = () => props.store.settings.seekStep();
  const toastErrors = useErrorToast(() => active() ? error() : undefined);
  useErrorToast(() => active() && completed() ? seasons.nextError() : undefined);
  const panel = signal(false);
  const diagnosticsOpen = signal(false);
  const railOpen = signal(true);
  const menuOpen = signal(false);
  const layer = signal<'hidden' | 'controls' | 'seek-preview'>('controls');
  const preview = signal<number | undefined>(undefined);
  const keyboardEngaged = signal(false);
  const controlsHovered = signal(false);
  const interaction = signal(0);
  const fullScreen = () => window?.fullScreen() ?? false;
  const quietWatching = () => props.store.settings.quietWatching();
  const panelCinema = () => dark();
  const playerWidth = () =>
    windowSize().width - (fullScreen() || quietWatching() ? 0 : desktopSidebarWidth());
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
  const joinedRail = () => !fullScreen() && !compactEpisodes() && (stacked() || railOpen());
  const mediaCorners = (): 'all' | 'left' | 'top' | 'none' => {
    if (fullScreen()) return 'none';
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
    fullScreen()
      ? windowSize().width
      : contentWidth() - (joinedRail() && !stacked() ? playerRailWidth() : 0);
  /** A picture narrower than the stage fades into its backdrop instead of ending at a seam. */
  const pictureMask = () =>
    pictureEdgeMask(
      stageWidth(),
      stageHeight(),
      pictureAspect(),
    );
  let playRef: ViewRef | undefined;
  let panelRef: ViewRef | undefined;
  let diagnosticsCloseRef: ViewRef | undefined;
  let diagnosticsEntryRef: ViewRef | undefined;
  const diagnosticsFocus = createPersonalRowFocus(() => undefined);
  let fullScreenRef: ViewRef | undefined;
  const controlsCanFocus = () =>
    !disposed && !leaving && active() && windowFocused(lifecycle())
    && !panel() && !diagnosticsOpen() && !menuOpen() && layer() === 'controls';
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
  const playPauseLabel = () => paused() || !enabled() ? t('player.play') : t('player.pause');
  const refresh = (retry = false) => {
    preview.set(undefined);
    playback.refresh(retry);
  };
  const seek = (value: number) => {
    playback.seek(value);
    preview.set(undefined);
    interaction.update((value) => value + 1);
  };
  const toggle = () => {
    playback.toggle();
    interaction.update((value) => value + 1);
  };
  const selectEpisode = (drama: Drama, episode: Episode) => {
    if (playback.selectEpisode(drama, episode) === 'current') closePanel();
  };
  const closePanel = () => {
    panel.set(false);
    layer.set('controls');
    keyboardEngaged.set(true);
    // Deferred control focus must never reactivate a visible inactive window.
    requestAnimationFrame(() => {
      if (controlsCanFocus()) panelRef?.focus();
    });
  };
  const sideRail = () => !fullScreen() && !stacked() && !compactEpisodes();
  const closeRail = () => {
    railOpen.set(false);
    layer.set('controls');
    keyboardEngaged.set(true);
    interaction.update((value) => value + 1);
    requestAnimationFrame(() => {
      if (controlsCanFocus()) panelRef?.focus();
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
  };
  const showControls = () => {
    layer.set('controls');
    keyboardEngaged.set(true);
    requestAnimationFrame(() => {
      if (controlsCanFocus()) (enabled() ? playRef : panelRef)?.focus();
    });
  };
  /** Pointer motion reveals the picture's chrome without taking keyboard focus from the page. */
  const revealControls = () => {
    if (panel() || diagnosticsOpen()) return;
    if (layer() !== 'controls') layer.set('controls');
    keyboardEngaged.set(false);
    interaction.update((value) => value + 1);
  };
  const holdControls = () => {
    if (panel() || diagnosticsOpen()) return;
    controlsHovered.set(true);
    interaction.update((value) => value + 1);
  };
  const releaseControls = () => {
    controlsHovered.set(false);
    interaction.update((value) => value + 1);
  };
  /** Keyboard entry reveals the chrome even when the pointer never moved over it. */
  const engageControls = () => {
    if (panel() || diagnosticsOpen()) return;
    if (layer() !== 'controls') layer.set('controls');
    keyboardEngaged.set(true);
    interaction.update((value) => value + 1);
  };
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
    queueDiagnosticsFocus(false, () => diagnosticsEntryRef);
  };
  const openDiagnostics = () => {
    diagnosticsOpen.set(true);
    queueDiagnosticsFocus(true, () => diagnosticsCloseRef);
  };
  const hideControls = () => {
    controlsHovered.set(false);
    layer.set('hidden');
    keyboardEngaged.set(false);
  };
  const leave = () => {
    playback.finish();
    leaving = true;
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
    if (fullScreen()) {
      window?.restore();
      return;
    }
    leave();
  };
  effect(() => {
    if (active()) return props.store.registerPlayerBack(back);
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
        if (controlsCanFocus()) fullScreenRef?.focus();
      });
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
    const timer = setTimeout(hideControls, 3000);
    return () => clearTimeout(timer);
  });
  effect(() => {
    if (
      !active() || !windowFocused(lifecycle()) || panel() || diagnosticsOpen()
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
    if (!keyboardEngaged()) {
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
  cleanup(() => {
    disposed = true;
    leaving = true;
    if (fullScreen()) window?.restore();
  });

  const activeDiagnosticRows = () =>
    playbackDiagnosticRows(
      props.store.playbackDiagnostics.active(),
      (providerId) => props.store.providerName(providerId),
    );
  /** Keep the floating summary inside the picture frame and clear of its rounded corners. */
  const diagnosticsOverlayMetrics = () => {
    const top = space('md');
    const left = space('md');
    const right = space('md');
    const bottom = space('md');
    const frameHeight = stageHeight();
    const frameWidth = contentWidth() - (joinedRail() && !stacked() ? playerRailWidth() : 0);
    return {
      top,
      left,
      width: Math.min(328, Math.max(200, frameWidth - left - right)),
      maxHeight: Math.max(space('3xl') * 4, frameHeight - top - bottom),
    };
  };
  const EpisodesRail = (railProps: { compact: boolean }) => (
    <PlayerEpisodeRail
      seasons={seasons}
      detail={seasonDetail}
      drama={props.drama}
      episode={props.episode}
      width={stacked()
        ? contentWidth() - (joinedRail() && !dark() ? border * 2 : 0)
        : playerRailWidth()}
      height={!railProps.compact && !stacked() ? stageHeight() : undefined}
      stacked={stacked()}
      compact={railProps.compact}
      playingIdentity={playingIdentity()}
      resume={props.store.resume}
      cinema={dark()}
      joined={joinedRail() ? (stacked() ? 'top' : 'left') : undefined}
      onBrowse={cancelSuccessor}
      onSelect={selectEpisode}
      onClose={railProps.compact || stacked() ? undefined : closeRail}
    />
  );

  const StageStatusOverlay = () => (
    <If when={preparing() || buffering() || error() || completed()}>
      <View
        class='absolute inset-0 items-center justify-center bg-cinema/70 p-6'
        style={{ backdropFilter: cinemaBackdropFilter, ...mediaCornerRadius() }}
      >
        <View
          class='items-center w-full'
          style={{
            gap: space('lg'),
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
            <CinemaText
              variant='title'
              align='center'
            >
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
            <CinemaButton
              label={t('player.replay')}
              icon={Play}
              onPress={toggle}
            />
          </If>
        </View>
      </View>
    </If>
  );

  return (
    <ThemeScope appearance={colorScheme()} testID='player' class='flex-1 bg-background'>
      <If when={!fullScreen()}>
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
          paddingHorizontal: fullScreen() ? 0 : gutter(),
          // The side rail ends with the picture; only the stacked episode grid needs room below.
          paddingBottom: fullScreen() || !stacked() ? 0 : space('3xl') * 5,
        }}
      >
        <View
          testID='player-theatre'
          class={fullScreen()
            ? 'w-full'
            : joinedRail()
            ? `${stacked() ? 'flex-col' : 'flex-row'} overflow-hidden ${
              dark() ? 'bg-cinema-control' : 'border border-border bg-card'
            }`
            : stacked()
            ? 'flex-col'
            : 'flex-row items-start'}
          style={{
            ...(joinedRail() ? { borderRadius: radius('xl') } : {}),
            gap: fullScreen() || joinedRail() ? 0 : space('lg'),
          }}
        >
          <View
            class={fullScreen() || stacked() ? 'w-full min-w-0' : 'flex-1 min-w-0'}
          >
            <View
              testID='player-media-frame'
              class='relative bg-cinema overflow-hidden'
              onMouseMove={revealControls}
              style={{
                ...mediaCornerRadius(),
              }}
            >
              <CinemaStage
                image={poster()}
                imageTitle={dramaTitle(props.drama.title)}
                posterVisible={!loaded()}
                height={stageHeight()}
                corners={mediaCorners()}
              >
                <View
                  class='absolute inset-0'
                  style={{ maskImage: pictureMask() }}
                >
                  <PlayerMedia
                    session={playback}
                    renderer={props.mediaRenderer}
                    audioSession='playback'
                  />
                  <CinemaStageAction
                    label={paused() ? t('player.stageAction.play') : t('player.stageAction.pause')}
                    showPlay={paused() && !buffering() && !completed() && !error()}
                    disabled={!enabled()}
                    onPress={() => {
                      revealControls();
                      toggle();
                    }}
                  />
                  <StageStatusOverlay />
                </View>
              </CinemaStage>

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
                        playback.setQuality(value);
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
                      onChange={(value) => playback.setRate(Number(value))}
                      onOpenChange={menuOpen.set}
                    />
                    <PlayerVolume
                      value={volume()}
                      disabled={!enabled()}
                      onChange={playback.setVolume}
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
                        diagnosticsEntryRef = ref;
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

              <If when={diagnosticsOpen()}>
                <PlayerDiagnosticsOverlay
                  rows={activeDiagnosticRows}
                  metrics={diagnosticsOverlayMetrics()}
                  closeAction={
                    <CinemaButton
                      testID='player-diagnostics-close'
                      label={t('player.diagnostics.close')}
                      icon={X}
                      iconOnly
                      quiet
                      buttonRef={(ref) => {
                        diagnosticsCloseRef = ref;
                        diagnosticsFocus.wake();
                      }}
                      onPress={closeDiagnostics}
                    />
                  }
                />
              </If>
            </View>
            <If when={!fullScreen() && compactEpisodes()}>
              <View style={{ paddingTop: space('md') }}>
                <EpisodesRail compact />
              </View>
            </If>
            <If when={props.store.warning()}>
              <Notice
                error
                message={props.store.warning()}
                tone={fullScreen() ? 'cinema' : 'page'}
              />
            </If>
          </View>
          <If when={!fullScreen() && !compactEpisodes()}>
            <If when={stacked() || railOpen()}>
              <EpisodesRail compact={false} />
            </If>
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
            transport
            quiet
            onPress={closePanel}
          />
        </View>
        <SeasonEpisodes
          cinema={panelCinema()}
          seasons={seasons}
          detail={seasonDetail}
          drama={props.drama}
          episode={props.episode}
          playingIdentity={playingIdentity()}
          resume={props.store.resume}
          onBrowse={cancelSuccessor}
          onSelect={selectEpisode}
          testID='focus-entry-episode-panel'
        />
      </EpisodePanel>
    </ThemeScope>
  );
}
