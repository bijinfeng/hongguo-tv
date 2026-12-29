import { cleanup, effect, lifecycle, signal, untracked } from 'nsh';
import { CoreError, type Drama, type Episode, play } from '../../../../core-client/src/index';
import { dramaIdentity, episodeIdentity, providerId } from '../../content-identity';
import { type LocalizedText, resolveText, text } from '../../i18n';
import {
  canRetainPlayback,
  playbackActivity,
  playbackForeground,
  playbackSuccessor,
} from '../../playback';
import { windowFocused, type WindowVisibilityState } from '../../window-visibility';
import { defaultPreferences } from '../../settings';
import { createSeasons, isFinalEpisode } from '../../seasons';
import { createSeasonDetail, seasonEpisode } from '../../season-detail';
import {
  playbackDiagnosticErrorCode,
  playbackDiagnosticFailureMessage,
  type PlaybackDiagnosticSession,
} from '../../playback-diagnostics';
import { subscribePlaybackTelemetry } from '../../pages/player/playback-telemetry';
import { createMediaLease } from '../../pages/player/media-session';
import { createPlayerStatistics } from '../../pages/player/statistics';
import { watchContentType } from '../../watch-statistics';
import { type Representation, videoErrorCodes, type VideoFailure } from './media-model';
import type { Store } from '../../store';

export interface PlaybackSessionOptions {
  drama: Drama;
  episode: Episode;
  store: Store;
  active: () => boolean;
  windowState?: () => WindowVisibilityState | null | undefined;
  backgroundPlaybackAvailable?: boolean;
  backgroundContinuation?: boolean;
  onPlay: (drama: Drama, episode: Episode, backgroundContinuation: boolean) => void;
  onFailure?: (stage: 'prepare' | 'media') => void;
  onEnd?: () => void;
}

/** One media lease, checkpoint stream and statistics owner, independent of player chrome. */
export function createPlaybackSession(options: PlaybackSessionOptions) {
  const active = options.active;
  const seasons = createSeasons(
    options.store.request,
    () => options.drama,
    active,
    () => options.store.providerSupports(options.drama.provider_id, 'seasons') === true,
  );
  const seasonDetail = createSeasonDetail(options.store.request, seasons, active);
  const media = signal<Representation | undefined>(undefined);
  const pictureAspect = signal<number | undefined>(undefined);
  const preparing = signal(true);
  const loaded = signal(false);
  const paused = signal(false);
  const completed = signal(false);
  const position = signal(0);
  const duration = signal(0);
  const errorState = signal<LocalizedText | undefined>(undefined);
  const error = () => resolveText(errorState());
  const buffering = signal(false);
  const quality = signal(
    options.store.settings.defaultQuality() === 'auto'
      ? ''
      : options.store.settings.defaultQuality(),
  );
  const qualities = signal<string[]>([]);
  const volume = signal(
    options.store.settings.rememberVolume()
      ? options.store.settings.volume()
      : defaultPreferences.volume,
  );
  const rate = signal(Number(options.store.settings.defaultRate()));
  const advancing = signal(false);
  const activity = playbackActivity();
  const retainedInBackground = signal(false);
  let disposed = false;
  let successorRevision = 0;
  let mediaControl: { seek: (position: number) => void } | undefined;
  let activityTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let diagnosticsSession: PlaybackDiagnosticSession | undefined;
  let telemetryRevision: number | undefined;
  let restorePosition = 0;
  let seekingTo: number | undefined;
  let hadBackground = false;
  let firstLoad = true;
  let mediaRetry = false;
  const { session, statistics, statisticsSampleTime } = createPlayerStatistics(
    options.store,
    options.drama,
    options.episode,
  );
  const resetActivity = () => {
    if (activityTimer !== undefined) clearTimeout(activityTimer);
    activityTimer = undefined;
    activity.reset();
    advancing.set(false);
  };
  const cancelSuccessor = () => {
    successorRevision++;
    seasons.cancelNext();
  };
  const checkpoint = () => session.save();
  const discardDiagnostics = (preserveFailure = false) => {
    if (preserveFailure && (retryTimer !== undefined || error())) {
      diagnosticsSession?.finalizeFailed();
    }
    diagnosticsSession?.abandon();
    diagnosticsSession = undefined;
    telemetryRevision = undefined;
  };
  const lease = createMediaLease({
    media,
    preparing,
    loaded,
    buffering,
    error: errorState,
    qualities,
    onPending: () => {
      mediaControl = undefined;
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
    onFailed: () => options.onFailure?.('prepare'),
  });
  const enabled = () => loaded() && !error() && !preparing();
  const playbackVisible = () => playbackForeground(lifecycle(), active(), options.windowState?.());
  const backgroundEnabled = () =>
    options.backgroundPlaybackAvailable === true
    && options.store.settings.backgroundPlayback();
  const playbackAllowed = () =>
    playbackVisible()
    || (active() && backgroundEnabled() && retainedInBackground());
  const running = () => enabled() && playbackAllowed() && !paused() && !buffering() && !completed();
  const playingIdentity = () => running() && advancing() ? dramaIdentity(options.drama) : undefined;
  const refresh = (retry = false) => {
    cancelSuccessor();
    checkpoint();
    statistics.reset();
    void statistics.flush(true);
    if (!firstLoad) restorePosition = position();
    if (retry && diagnosticsSession) diagnosticsSession.retryAttempt();
    else {
      diagnosticsSession?.abandon();
      diagnosticsSession = options.store.playbackDiagnostics.begin({
        providerId: providerId(options.drama),
      });
    }
    telemetryRevision = undefined;
    const requestedQuality = quality();
    void lease.prepare(async (abort) => {
      try {
        return await play(options.drama, options.episode, abort, { quality: requestedQuality });
      } catch (reason) {
        if (
          requestedQuality !== '' && !abort.aborted && reason instanceof CoreError
          && reason.code === 'PLAYBACK_QUALITY_UNAVAILABLE'
        ) {
          if (quality() === requestedQuality) quality.set('');
          return await play(options.drama, options.episode, abort, { quality: '' });
        }
        throw reason;
      }
    });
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
    mediaControl?.seek(next);
  };
  const next = () =>
    options.drama.episodes?.find(
      (episode) => episode.index === options.episode.index + 1 && !episode.locked,
    );
  const startEpisode = (drama: Drama, candidate: Episode, automatic = false) => {
    if (disposed || !active() || !playbackAllowed()) return false;
    if (!automatic && !windowFocused(lifecycle())) return false;
    const episode = seasonEpisode(drama, candidate);
    if (!episode) return false;
    cancelSuccessor();
    if (
      dramaIdentity(drama) === dramaIdentity(options.drama)
      && episodeIdentity(drama, episode) === episodeIdentity(options.drama, options.episode)
    ) return 'current' as const;
    statistics.reset();
    void statistics.flush(true);
    checkpoint();
    options.onPlay(drama, episode, automatic && !playbackVisible() && retainedInBackground());
    return 'started' as const;
  };
  const selectEpisode = (drama: Drama, episode: Episode) => {
    cancelSuccessor();
    const selected = seasonDetail.drama();
    if (
      !selected || dramaIdentity(selected) !== dramaIdentity(drama)
      || seasons.selectedId() !== drama.series_id
    ) return false;
    return startEpisode(drama, episode);
  };
  const nextEpisode = (automatic = false) => {
    cancelSuccessor();
    const episode = next();
    if (episode) startEpisode(options.drama, episode, automatic);
  };
  const nextSeason = async (retry = false) => {
    if (
      disposed || !active() || !windowFocused(lifecycle()) || error() || !completed()
      || !isFinalEpisode(options.drama, options.episode)
    ) return;
    const revision = ++successorRevision;
    const drama = options.drama;
    const episode = options.episode;
    const result = await (retry ? seasons.retryNext() : seasons.next(drama, episode));
    if (
      !result || disposed || revision !== successorRevision || !active()
      || !windowFocused(lifecycle()) || error() || !completed()
      || dramaIdentity(options.drama) !== dramaIdentity(drama)
      || episodeIdentity(options.drama, options.episode) !== episodeIdentity(drama, episode)
    ) return;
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
  };
  const pause = () => {
    if (disposed) return;
    cancelSuccessor();
    if (retryTimer !== undefined) {
      clearTimeout(retryTimer);
      retryTimer = undefined;
      buffering.set(false);
      diagnosticsSession?.finalizeFailed();
      errorState.set(text('player.playbackFailed'));
    }
    paused.set(true);
    resetActivity();
    statistics.reset();
    diagnosticsSession?.lockFirstFrame();
    checkpoint();
  };
  const finish = () => {
    cancelSuccessor();
    checkpoint();
    statistics.reset();
    void statistics.flush(true);
    discardDiagnostics(true);
  };
  effect(() => {
    if (!running()) untracked(resetActivity);
  });
  effect(() => {
    if (active()) return options.store.registerPlayerCheckpoint(checkpoint);
  });
  effect(() => {
    if (active()) return options.store.registerPlayerPause(pause);
  });
  effect(() => {
    const foreground = playbackVisible();
    const background = backgroundEnabled();
    const currentLifecycle = lifecycle();
    const currentWindow = options.windowState?.();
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
        !hadBackground && canRetainPlayback({
          supported: options.backgroundPlaybackAvailable === true,
          enabled: background,
          pageActive,
          lifecycle: currentLifecycle,
          window: currentWindow,
          started: !firstLoad || options.backgroundContinuation === true,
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
    if (!active()) return;
    return subscribePlaybackTelemetry((event) => {
      const revision = telemetryRevision;
      if (revision === undefined || !lease.current(revision)) return;
      if (event.kind === 'first-frame') diagnosticsSession?.firstFrame(event.binding);
      else {
        diagnosticsSession?.frameCounter(event.binding, event.dropped_frames, event.total_frames);
      }
    });
  });
  cleanup(() => {
    disposed = true;
    resetActivity();
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    cancelSuccessor();
    checkpoint();
    discardDiagnostics(true);
    void statistics.dispose();
    lease.dispose();
  });
  const mediaEvents = {
    onRef: (control: { seek: (position: number) => void }) => {
      mediaControl = control;
    },
    onLoad: (info: { duration: number; width?: number; height?: number }) => {
      const total = info.duration;
      diagnosticsSession?.loaded({ duration: total, width: info.width, height: info.height });
      resetActivity();
      statistics.reset();
      duration.set(total);
      loaded.set(true);
      buffering.set(false);
      const resume = options.store.settings.rememberPosition()
        ? options.store.resume(options.drama)
        : undefined;
      const saved = dramaIdentity(resume?.drama ?? options.drama) === dramaIdentity(options.drama)
          && resume?.video_id === options.episode.video_id && !resume.completed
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
        requestAnimationFrame(() => {
          if (owner !== undefined && lease.current(owner) && seekingTo !== undefined) {
            mediaControl?.seek(seekingTo);
          }
        });
      }
      restorePosition = 0;
    },
    onProgress: (time: number, total: number) => {
      if (completed() || error() || !loaded() || !playbackAllowed()) return;
      diagnosticsSession?.progress(total);
      if (seekingTo !== undefined) {
        if (Math.abs(time - seekingTo) > Math.max(1, rate() + 0.5)) return;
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
        rate: rate(),
        active: playbackAllowed(),
        ready: loaded(),
        paused: paused(),
        buffering: buffering(),
        ended: completed(),
        seeking: seekingTo !== undefined,
        type: watchContentType(options.drama.content_type),
        genre: options.drama.tags?.[0],
      });
      position.set(time);
      duration.set(total);
      session.update(time, total, !paused() && !buffering() && loaded());
    },
    onBuffer: (value: boolean) => {
      if (value) statistics.reset();
      buffering.set(value);
    },
    onError: (failure: VideoFailure, revision: number) => {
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
      options.onFailure?.('media');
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
    },
    onEnd: () => {
      if (completed() || error() || !loaded() || !playbackAllowed() || paused()) return;
      diagnosticsSession?.end();
      session.end();
      statistics.reset();
      void statistics.flush(true);
      completed.set(true);
      paused.set(true);
      options.onEnd?.();
      const successor = playbackSuccessor(
        {
          autoplayNext: options.store.settings.autoplayNext(),
          autoplayNextSeason: options.store.settings.autoplayNextSeason(),
        },
        !!next(),
        isFinalEpisode(options.drama, options.episode),
      );
      if (successor === 'next-episode') nextEpisode(true);
      else if (successor === 'next-season') void nextSeason();
    },
  };
  return {
    seasons,
    seasonDetail,
    media: () => media(),
    pictureAspect: () => pictureAspect(),
    preparing: () => preparing(),
    loaded: () => loaded(),
    paused: () => paused(),
    completed: () => completed(),
    position: () => position(),
    duration: () => duration(),
    error,
    buffering: () => buffering(),
    quality: () => quality(),
    qualities: () => qualities(),
    volume: () => volume(),
    rate: () => rate(),
    setQuality: (value: string) => quality.set(value),
    setVolume: (value: number) => volume.set(value),
    setRate: (value: number) => rate.set(value),
    enabled,
    playbackAllowed,
    playingIdentity,
    checkpoint,
    cancelSuccessor,
    refresh,
    seek,
    next,
    startEpisode,
    selectEpisode,
    nextEpisode,
    nextSeason,
    pause,
    toggle,
    finish,
    current: lease.current,
    mediaEvents,
    commitVolume: (value: number) => {
      if (options.store.settings.rememberVolume()) options.store.settings.setVolume(value);
    },
  };
}

export type PlaybackSession = ReturnType<typeof createPlaybackSession>;
