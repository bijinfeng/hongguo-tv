import {
  BackButton,
  CinemaButton,
  CinemaChips,
  CinemaControls,
  CinemaSlider,
  CinemaStageAction,
  EpisodePanel,
  Notice,
} from '../../../ui/src/tv';
import { t } from 'nsh/i18n';
import {
  cleanup,
  colorScheme,
  effect,
  type JSX,
  keymap,
  lifecycle,
  signal,
  View,
  type ViewRef,
  windowSize,
} from 'nsh';
import { Icon } from 'nsh-icon';
import { ThemeScope } from 'nsh-ui';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  List,
  Pause,
  Play,
  Settings,
  SkipForward,
  X,
} from 'nsh-icon-lucide';
import type { Drama, Episode } from '../../../core-client/src/index';
import {
  cinemaBackdropFilter,
  CinemaSettingRow,
  CinemaStage,
  CinemaText,
  controlMetrics,
  safeFrameInsets,
  space,
  useErrorToast,
} from '../../../ui/src/index';
import { createPersonalRowFocus } from '../business-row';
import { dramaTitle } from '../content-labels';
import { playbackTime as timeLabel } from '../format';
import { playbackDiagnosticRows } from '../playback-diagnostics';
import { PlayerDiagnosticsOverlay } from '../pages/player/PlayerDiagnosticsOverlay';
import { pictureEdgeMask } from '../pages/player/layout';
import { failureMarkSide, type MediaViewProps, overlayMeasure } from '../pages/player/media';
import { PlayerMedia } from '../pages/player/PlayerMedia';
import { PLAYBACK_RATES } from '../settings';
import { createPlaybackSession } from '../shared/player/session';
import type { Store } from '../store';
import { windowFocused } from '../window-visibility';
import { SeasonEpisodes } from './SeasonEpisodes';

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
      style={focused()
        ? undefined
        : { width: controlMetrics('md', 'touch').height, paddingHorizontal: 0 }}
      onFocus={() => focused.set(true)}
      onBlur={() => focused.set(false)}
      onPress={props.onPress}
    />
  );
}

/** The TV owns its full-window picture, remote layers and panel focus, not the media session. */
export function Player(props: {
  drama: Drama;
  episode: Episode;
  store: Store;
  active?: boolean;
  mediaRenderer?: (props: MediaViewProps) => JSX.Element;
}) {
  const active = () => props.active !== false;
  let disposed = false;
  let leaving = false;
  const panel = signal(false);
  const more = signal(false);
  const diagnosticsOpen = signal(false);
  const layer = signal<TvLayer>('controls');
  const preview = signal<number | undefined>(undefined);
  const keyboardEngaged = signal(false);
  const interaction = signal(0);
  const diagnosticsFocus = createPersonalRowFocus(() => undefined);
  const playback = createPlaybackSession({
    get drama() {
      return props.drama;
    },
    get episode() {
      return props.episode;
    },
    store: props.store,
    active,
    onPlay: (drama, episode) => {
      leaving = true;
      diagnosticsFocus.clear();
      props.store.nav.replace({ name: 'player', drama, episode });
    },
    onFailure: (stage) => {
      layer.set('controls');
      if (stage === 'media') {
        panel.set(false);
        more.set(false);
        diagnosticsOpen.set(false);
      }
    },
    onEnd: () => layer.set('controls'),
  });
  const {
    seasons,
    seasonDetail,
    pictureAspect,
    preparing,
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
  const interactive = () => !disposed && !leaving && active() && windowFocused(lifecycle());
  const overlayOpen = () => panel() || more() || diagnosticsOpen();
  const pictureMask = () =>
    pictureEdgeMask(windowSize().width, windowSize().height, pictureAspect());
  let playRef: ViewRef | undefined;
  let panelRef: ViewRef | undefined;
  let moreRef: ViewRef | undefined;
  let diagnosticsEntryRef: ViewRef | undefined;
  let diagnosticsCloseRef: ViewRef | undefined;
  let stageRef: ViewRef | undefined;
  /** The title already names the episode, so this line carries only the supplied total. */
  const episodeTotal = () => {
    const total = props.drama.episode_count ?? props.drama.episodes?.length;
    return total ? t('episode.total', { count: total }) : '';
  };
  const playPauseLabel = () => paused() || !enabled() ? t('player.play') : t('player.pause');
  const refresh = (retry = false) => {
    if (!interactive()) return;
    preview.set(undefined);
    playback.refresh(retry);
  };
  const seek = (value: number) => {
    if (!interactive()) return;
    playback.seek(value);
    preview.set(undefined);
    interaction.update((value) => value + 1);
  };
  const toggle = () => {
    if (!interactive()) return;
    playback.toggle();
    interaction.update((value) => value + 1);
  };
  const selectEpisode = (drama: Drama, episode: Episode) => {
    if (!interactive()) return;
    if (playback.selectEpisode(drama, episode) === 'current') closePanel();
  };
  const closePanel = () => {
    panel.set(false);
    layer.set('controls');
    keyboardEngaged.set(true);
    // A queued return belongs to this page and this layer, never a covered or leaving player.
    requestAnimationFrame(() => {
      if (interactive() && !overlayOpen() && layer() === 'controls') panelRef?.focus();
    });
  };
  const openEpisodes = () => {
    if (!interactive()) return;
    panel.set(true);
    layer.set('episode-panel');
  };
  const showControls = () => {
    if (!interactive()) return;
    layer.set('controls');
    keyboardEngaged.set(true);
    requestAnimationFrame(() => {
      if (interactive() && !overlayOpen() && layer() === 'controls') {
        (enabled() ? playRef : panelRef)?.focus();
      }
    });
  };
  /** Tab reveals the chrome but still lets the focused controls own navigation and activation. */
  const engageControls = () => {
    if (!interactive() || overlayOpen()) return;
    layer.set('controls');
    keyboardEngaged.set(true);
    interaction.update((value) => value + 1);
  };
  const closeMore = () => {
    more.set(false);
    keyboardEngaged.set(true);
    requestAnimationFrame(() => {
      if (interactive() && !overlayOpen() && layer() !== 'hidden') moreRef?.focus();
    });
  };
  /** The HUD yields back to playback settings and its diagnostics entry, not the picture. */
  const queueDiagnosticsFocus = (open: boolean, target: () => ViewRef | undefined) => {
    props.store.noteFocusIntent();
    const ownsIntent = props.store.focusGuard();
    diagnosticsFocus.queue(
      () =>
        !disposed && !leaving && active() && lifecycle() !== 'background'
        && diagnosticsOpen() === open && more() !== open && !panel() && ownsIntent(),
      () => ({ ref: target() }),
    );
  };
  const closeDiagnostics = () => {
    diagnosticsOpen.set(false);
    keyboardEngaged.set(true);
    more.set(true);
    queueDiagnosticsFocus(false, () => diagnosticsEntryRef);
  };
  const openDiagnostics = () => {
    if (!interactive()) return;
    more.set(false);
    diagnosticsOpen.set(true);
    queueDiagnosticsFocus(true, () => diagnosticsCloseRef);
  };
  const hideControls = () => {
    layer.set('hidden');
    keyboardEngaged.set(false);
    requestAnimationFrame(() => {
      if (interactive() && !overlayOpen() && layer() === 'hidden') stageRef?.focus();
    });
  };
  const leave = () => {
    if (!interactive()) return;
    leaving = true;
    diagnosticsFocus.clear();
    playback.finish();
    props.store.nav.pop();
  };
  const back = () => {
    if (!interactive()) return;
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
    if (layer() === 'seek-preview') {
      preview.set(undefined);
      hideControls();
      return;
    }
    // A failed stream has no playback to guard; hiding its controls would strand stage focus.
    if (layer() === 'controls' && !error()) {
      hideControls();
      return;
    }
    leave();
  };
  effect(() => {
    if (active()) return props.store.registerPlayerBack(back);
  });
  const previewSeek = (delta: number) => {
    if (!interactive()) return;
    cancelSuccessor();
    if (!enabled()) {
      showControls();
      return;
    }
    preview.set(Math.min(duration(), Math.max(0, (preview() ?? position()) + delta)));
    layer.set('seek-preview');
  };
  const confirmPreview = () => {
    if (!interactive()) return;
    if (preview() !== undefined) seek(preview()!);
    showControls();
  };
  effect(() => {
    if (!active()) return;
    // Host commands are input; lifecycle quiescence belongs to the session, not this adapter.
    return props.store.registerPlayerCommand((command) => {
      if (!interactive() || overlayOpen()) return;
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
  effect(() => {
    if (
      !interactive()
      || layer() !== 'controls'
      || paused()
      || !enabled()
      || buffering()
      || overlayOpen()
      || preview() !== undefined
      || keyboardEngaged()
      || completed()
    ) {
      return;
    }
    interaction();
    const timer = setTimeout(() => {
      if (interactive() && !overlayOpen() && layer() === 'controls') hideControls();
    }, 4000);
    return () => clearTimeout(timer);
  });
  effect(() => {
    if (!interactive() || overlayOpen()) return;
    const shortcuts = props.store.settings.playbackShortcuts();
    const removers = [
      keymap.bind(shortcuts.reveal, engageControls, {
        when: 'notEditing',
        passThrough: true,
      }),
    ];
    // Once engaged, focused sliders and buttons own their arrows and Space.
    if (!keyboardEngaged()) {
      removers.push(
        keymap.bind(
          shortcuts.toggle,
          () => {
            if (!interactive() || overlayOpen()) return;
            layer.set('controls');
            toggle();
          },
          { when: 'notEditing' },
        ),
      );
    }
    return () => removers.forEach((remove) => remove());
  });
  // The HUD is not a dialog, so it owns its dismissal key while it is open.
  effect(() => {
    if (!interactive() || !diagnosticsOpen()) return;
    return keymap.bind('escape', () => {
      if (interactive() && diagnosticsOpen()) closeDiagnostics();
    }, { when: 'always', overFocused: true });
  });
  effect(() => {
    if (
      !interactive()
      || overlayOpen()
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
    if (!interactive() || overlayOpen() || layer() !== 'hidden') return;
    const removers = [
      keymap.bind('up', openEpisodes, { when: 'notEditing' }),
      keymap.bind('down', showControls, { when: 'notEditing' }),
    ];
    return () => removers.forEach((remove) => remove());
  });
  cleanup(() => {
    disposed = true;
    leaving = true;
  });

  const activeDiagnosticRows = () =>
    playbackDiagnosticRows(
      props.store.playbackDiagnostics.active(),
      (providerId) => props.store.providerName(providerId),
    );
  /** Both the media and the HUD use the TV's full-window frame, clear of its safe edges. */
  const diagnosticsOverlayMetrics = () => {
    const top = Math.max(space('lg'), safeFrameInsets().top);
    const left = Math.max(space('lg'), safeFrameInsets().left);
    const right = Math.max(space('lg'), safeFrameInsets().right);
    const bottom = Math.max(space('lg'), safeFrameInsets().bottom);
    return {
      top,
      left,
      width: Math.min(328, Math.max(200, windowSize().width - left - right)),
      maxHeight: Math.max(space('3xl') * 4, windowSize().height - top - bottom),
    };
  };

  return (
    <ThemeScope appearance={colorScheme()} testID='player' class='flex-1 bg-background'>
      <View testID='player-media-scroll' class='flex-1 min-h-0 min-w-0'>
        <View testID='player-theatre' class='w-full' style={{ height: '100%' }}>
          <View class='w-full min-w-0' style={{ height: '100%' }}>
            <View
              testID='player-media-frame'
              class='relative bg-cinema overflow-hidden'
              style={{ height: '100%', borderRadius: 0 }}
            >
              <CinemaStage
                imageTitle={dramaTitle(props.drama.title)}
                height={windowSize().height}
                corners='none'
              >
                <View class='absolute inset-0' style={{ maskImage: pictureMask() }}>
                  <PlayerMedia
                    session={playback}
                    renderer={props.mediaRenderer}
                    audioSession='default'
                  />
                  <CinemaStageAction
                    label={layer() === 'seek-preview'
                      ? t('player.stageAction.confirmSeek')
                      : t('player.stageAction.showControls')}
                    disabled={layer() !== 'hidden' && layer() !== 'seek-preview'}
                    buttonRef={(ref) => {
                      stageRef = ref;
                    }}
                    onPress={() => layer() === 'seek-preview' ? confirmPreview() : showControls()}
                  />
                  <If when={preparing() || buffering() || error() || completed()}>
                    <View
                      class='absolute inset-0 items-center justify-center bg-cinema/70 p-6'
                      style={{ backdropFilter: cinemaBackdropFilter }}
                    >
                      <View
                        class='items-center w-full'
                        style={{ gap: space('lg'), maxWidth: overlayMeasure }}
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
                          <CinemaButton
                            label={t('player.replay')}
                            icon={Play}
                            onPress={toggle}
                          />
                        </If>
                      </View>
                    </View>
                  </If>
                </View>
              </CinemaStage>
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
                      onPress={openEpisodes}
                    />
                    <TvControlButton
                      testID='player-more'
                      label={t('player.more')}
                      icon={Settings}
                      buttonRef={(ref) => {
                        moreRef = ref;
                      }}
                      onPress={() => {
                        if (!interactive()) return;
                        diagnosticsOpen.set(false);
                        more.set(true);
                      }}
                    />
                  </View>
                </View>
              </CinemaControls>
              <If when={diagnosticsOpen()}>
                <PlayerDiagnosticsOverlay
                  rows={activeDiagnosticRows}
                  focusable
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
            <If when={props.store.warning()}>
              <Notice error message={props.store.warning()} tone='cinema' />
            </If>
          </View>
        </View>
      </View>
      <EpisodePanel
        open={panel()}
        onClose={closePanel}
        cinema
        label={t('episode.episodes')}
      >
        <View class='flex-row items-center justify-between'>
          <CinemaText variant='title' headingLevel={2} testID='player-episodes-panel-title'>
            {t('episode.episodes')}
          </CinemaText>
          <CinemaButton
            label={t('player.episodePanelClose')}
            icon={X}
            iconOnly
            onPress={closePanel}
          />
        </View>
        <SeasonEpisodes
          cinema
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
      <EpisodePanel
        open={more()}
        onClose={closeMore}
        cinema
        label={t('player.playbackSettings')}
      >
        <View class='flex-row items-center justify-between'>
          <CinemaText variant='title' headingLevel={2} testID='player-settings-panel-title'>
            {t('player.playbackSettings')}
          </CinemaText>
          <CinemaButton
            label={t('player.playbackSettingsClose')}
            icon={X}
            iconOnly
            onPress={closeMore}
          />
        </View>
        <View testID='focus-entry-playback-settings' style={{ gap: space('lg') }}>
          <CinemaSettingRow label={t('player.speedShort')} cinema>
            {/* The panel already owns the remote, so each rate and quality stays on its row. */}
            <CinemaChips
              label={t('player.speed')}
              value={rate()}
              items={PLAYBACK_RATES.map((value) => ({ value, title: `${value}×` }))}
              disabled={!enabled()}
              onChange={(value) => playback.setRate(Number(value))}
            />
          </CinemaSettingRow>
          <CinemaSettingRow label={t('player.quality')} cinema>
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
                playback.setQuality(value);
                // The selected marker restores chip focus after the replacement media lands.
                refresh();
              }}
            />
          </CinemaSettingRow>
          <CinemaSettingRow label={t('player.volume')} cinema>
            <CinemaSlider
              label={t('player.volume')}
              compact
              value={volume()}
              max={1}
              disabled={!enabled()}
              onChange={playback.setVolume}
              onCommit={commitVolume}
            />
          </CinemaSettingRow>
          <CinemaSettingRow label={t('player.diagnostics.title')} cinema>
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
