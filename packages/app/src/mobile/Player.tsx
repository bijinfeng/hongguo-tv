import { cleanup, effect, Image, PanResponder, signal, Text, View, windowSize } from 'nsh';
import { t } from 'nsh/i18n';
import { Slider, ThemeScope } from 'nsh-ui';
import { Icon } from 'nsh-icon';
import {
  ChevronLeft,
  CircleAlert,
  Gauge,
  List,
  Lock,
  MoreHorizontal,
  Pause,
  Play,
  Ratio,
  RotateCw,
  X,
  Zap,
} from 'nsh-icon-lucide';
import {
  CinemaText,
  controlMetrics,
  ErrorToasts,
  safeFrameInsets,
  space,
} from '../../../ui/src/index';
import {
  MOBILE_PILL,
  MobileButton,
  mobileColor,
  MobileEpisodeButton as EpisodeButton,
  MobilePlayerGlass as Glass,
  MobilePlayerGlassButton as GlassButton,
  MobileSegmented as Segmented,
  MobileSheet as Sheet,
  MobileSwitchRow as SwitchRow,
  MobileText as MText,
  Notice,
} from '../../../ui/src/mobile';
import { createPlaybackSession } from '../shared/player/session';
import { PlayerMedia } from '../pages/player/PlayerMedia';
import { failureMarkSide, overlayMeasure } from '../pages/player/media';
import { SeasonPicker } from './SeasonPicker';
import { dramaIdentity, providerId } from '../content-identity';
import { dramaTitle } from '../content-labels';
import { playbackTime as timeLabel } from '../format';
import { PLAYBACK_RATES, type PlaybackRate } from '../settings';
import type { Drama, Episode } from '../../../core-client/src/index';
import type { Store } from '../store';

type PlayerProps = {
  drama: Drama;
  episode: Episode;
  store: Store;
  active: boolean;
  backgroundContinuation?: boolean;
};

/** One touch control on the phone player's glass bottom panel: icon over a compact label. */
function PhoneTouchControl(props: {
  icon: string;
  label: string;
  accessibilityLabel: string;
  testID?: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <View
      testID={props.testID}
      role='button'
      accessibilityLabel={props.accessibilityLabel}
      onPress={props.onPress}
      class='items-center justify-center'
      style={{ width: 54, height: 48, gap: 2 }}
    >
      <Icon
        icon={props.icon}
        size={22}
        class={props.selected ? 'text-accent-foreground' : 'text-cinema-foreground'}
      />
      <Text
        style={{
          fontSize: 12,
          lineHeight: 15,
          fontWeight: 500,
          color: props.selected ? mobileColor('mobile-player-accent') : '#FFFFFFF0',
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

/** Quick preset pill inside the floating glass speed card and episode range strip. */
function PhoneSpeedChip(props: {
  label: string;
  selected: boolean;
  testID: string;
  tone?: 'glass' | 'range';
  onPress: () => void;
}) {
  const range = () => props.tone === 'range';
  return (
    <View
      testID={props.testID}
      role='button'
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      class='items-center justify-center flex-1'
      style={{
        height: 44,
        borderRadius: MOBILE_PILL,
        borderWidth: range() ? 0 : 1,
        borderColor: props.selected ? 'rgba(255,255,255,0.36)' : 'rgba(255,255,255,0.14)',
        backgroundColor: range()
          ? props.selected
            ? 'rgba(244,63,94,0.22)'
            : 'rgba(255,255,255,0.10)'
          : props.selected
          ? 'rgba(255,255,255,0.22)'
          : 'rgba(255,255,255,0.08)',
      }}
    >
      <Text
        style={{
          fontSize: 12,
          lineHeight: 16,
          fontWeight: props.selected ? 700 : 500,
          color: range()
            ? props.selected
              ? '#FFB3C1'
              : 'rgba(255,255,255,0.78)'
            : '#FFFFFF',
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

/** Target page owns touch input, chrome visibility and sheet lifecycles. */
export function Player(props: PlayerProps) {
  return (
    <ErrorToasts.Provider value={false}>
      <TouchPlayer {...props} />
    </ErrorToasts.Provider>
  );
}

function TouchPlayer(props: PlayerProps) {
  const panel = signal(false);
  const more = signal(false);
  const preview = signal<number | undefined>(undefined);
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
  const phoneDoubleTapWindow = 300;
  const phoneAspectShort = () =>
    phoneAspect() === 'original'
      ? t('mobile.player.aspectShort.original')
      : phoneAspect() === 'stretch'
      ? t('mobile.player.aspectShort.stretch')
      : t('mobile.player.aspectShort.cover');
  const phoneFit = (): 'contain' | 'cover' | 'fill' =>
    phoneAspect() === 'original' ? 'contain' : phoneAspect() === 'stretch' ? 'fill' : 'cover';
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

  const playback = createPlaybackSession({
    ...props,
    active: () => props.active,
    backgroundPlaybackAvailable: false,
    onPlay: (drama, episode, backgroundContinuation) => {
      props.store.nav.replace({ name: 'player', drama, episode, backgroundContinuation });
    },
    onFailure: (stage) => {
      if (stage === 'media') {
        panel.set(false);
        more.set(false);
      }
    },
  });
  const {
    media,
    preparing,
    paused,
    completed,
    position,
    duration,
    error,
    buffering,
    enabled,
    seasons,
    seasonDetail,
    cancelSuccessor,
    next,
    startEpisode,
  } = playback;
  effect(() => playback.setRate(phoneHolding() ? 2 : phoneRate()));
  const poster = () => props.drama.cover_fallback || props.drama.cover;
  const playPauseLabel = () => paused() || !enabled() ? t('player.play') : t('player.pause');
  const closePanel = () => panel.set(false);
  const closeMore = () => more.set(false);
  const refresh = (retry = false) => {
    preview.set(undefined);
    playback.refresh(retry);
  };
  const seek = (value: number) => {
    preview.set(undefined);
    playback.seek(value);
  };
  const toggle = playback.toggle;
  const selectEpisode = (drama: Drama, episode: Episode) => {
    if (playback.selectEpisode(drama, episode) === 'current') closePanel();
  };
  const nextSeason = playback.nextSeason;
  const leave = () => {
    playback.finish();
    props.store.nav.pop();
  };
  const back = () => {
    cancelSuccessor();
    if (phoneSpeedOpen()) {
      phoneSpeedOpen.set(false);
      return;
    }
    if (phoneLocked()) {
      phoneLocked.set(false);
      showPhoneNotice(t('mobile.player.unlocked'));
      return;
    }
    if (panel()) {
      closePanel();
      return;
    }
    if (more()) {
      closeMore();
      return;
    }
    leave();
  };
  effect(() => {
    if (props.active) return props.store.registerPlayerBack(back);
  });
  cleanup(() => {
    if (phoneHoldTimer !== undefined) clearTimeout(phoneHoldTimer);
    if (phoneNoticeTimer !== undefined) clearTimeout(phoneNoticeTimer);
    if (phoneFlashTimer !== undefined) clearTimeout(phoneFlashTimer);
    if (phoneTapTimer !== undefined) clearTimeout(phoneTapTimer);
  });
  const statusAction = (
    action: { label: string; icon?: string; testID?: string; onPress: () => void },
  ) => <MobileButton {...action} variant='accent' size='lg' class='w-full' />;
  const toastErrors = false;
  const stageStatusOverlay = () => (
    <If when={preparing() || buffering() || error() || completed()}>
      <View
        class='absolute items-center justify-center'
        // Own the frame's radius so its backdrop stays clipped on Web.
        style={{
          left: !error() && !completed() ? 56 : 20,
          right: !error() && !completed() ? 56 : 20,
          top: windowSize().width > windowSize().height ? 58 : 132,
          padding: !error() && !completed()
            ? 10
            : windowSize().width > windowSize().height
            ? 10
            : 18,
          borderRadius: !error() && !completed() ? 9999 : 24,
          borderWidth: !error() && !completed() ? 1 : 0,
          borderColor: !error() && !completed() ? 'rgba(255,255,255,0.14)' : undefined,
          backgroundColor: !error() && !completed() ? 'rgba(8,6,5,0.56)' : 'rgba(8,6,5,0.72)',
          backdropFilter: 'blur(24px) saturate(175%)',
          zIndex: 5,
        }}
      >
        <View
          class='items-center w-full'
          style={{
            gap: !error() && !completed()
              ? 0
              : windowSize().width > windowSize().height
              ? 4
              : space('sm'),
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
            {statusAction({
              testID: 'player-retry',
              label: t('player.retry'),
              onPress: () => refresh(false),
            })}
          </If>
          <If when={!error()}>
            <CinemaText
              variant={!error() && !completed() ? 'stage-info' : 'title'}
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
              {statusAction({
                testID: 'player-next-season-retry',
                label: t('player.nextSeasonRetry'),
                onPress: () => void nextSeason(true),
              })}
            </If>
            {statusAction({
              label: t('player.replay'),
              icon: Play,
              onPress: toggle,
            })}
          </If>
        </View>
      </View>
    </If>
  );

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
      if (phoneLocked()) return;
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
      if (!active || phoneLocked()) return;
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
      if (!active || phoneLocked()) return;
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
      if (now - phoneLastTap < phoneDoubleTapWindow) {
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
        }, phoneDoubleTapWindow);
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
    paddingBottom: land()
      ? safeFrameInsets().bottom + 10
      : safeFrameInsets().bottom + 12,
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
            <PlayerMedia session={playback} audioSession='default' fit={phoneFit()} />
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
            {stageStatusOverlay()}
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
              radius={MOBILE_PILL}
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
            <View style={{ paddingHorizontal: 14 }}>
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
                }}
                onChangeEnd={({ value }) => {
                  if (typeof value === 'number') {
                    preview.set(undefined);
                    seek(value);
                  }
                }}
                class='w-full'
                style={{ height: 32 }}
                trackStyle={{
                  height: 4,
                  borderRadius: 9999,
                  backgroundColor: 'rgba(255,255,255,0.24)',
                }}
                rangeStyle={{
                  borderRadius: 9999,
                  backgroundColor: mobileColor('mobile-player-accent'),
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
            </View>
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
              <PhoneTouchControl
                icon={List}
                label={t('episode.episodes')}
                accessibilityLabel={t('episode.episodes')}
                testID='player-episodes'
                onPress={openPhoneEpisodes}
              />
              <PhoneTouchControl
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
                accessibilityState={{ disabled: !enabled() }}
                disabled={!enabled()}
                onPress={() => {
                  if (!enabled()) return;
                  toggle();
                  flashPhone(paused() ? 'pause' : 'play');
                }}
                class='items-center justify-center rounded-full'
                style={{
                  width: 52,
                  height: 52,
                  opacity: enabled() ? 1 : 0.52,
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
              <PhoneTouchControl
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
              <PhoneTouchControl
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
                radius={MOBILE_PILL}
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
                radius={MOBILE_PILL}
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
            <SeasonPicker
              seasons={seasons}
              resume={props.store.resume}
              playingIdentity={dramaIdentity(props.drama)}
              onChange={() => phoneRangePage.set(0)}
            />
            <If when={phoneRangeCount() > 1}>
              <View style={{ gap: 8 }}>
                <View class='flex-row flex-wrap' style={{ gap: 8 }}>
                  <Each
                    of={Array.from({ length: phoneRangeCount() }, (_, index) => index)}
                    key={(index) => index}
                  >
                    {(index) => (
                      <PhoneSpeedChip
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
                    backgroundColor: mobileColor('mobile-player-accent'),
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
                      <PhoneSpeedChip
                        label={value() === 1 ? '1.0×' : `${value()}×`}
                        selected={Math.abs(phoneRate() - value()) < 0.001}
                        testID={`player-speed-${value()}`}
                        onPress={() => setPhoneRate(value(), true)}
                      />
                    )}
                  </Each>
                </View>
              </Glass>
            </View>
          </If>
        </View>
      </View>
    </ThemeScope>
  );
}
