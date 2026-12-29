import { CoreError } from '../../../../core-client/src/index';
import { playbackLease } from '../../playback';
import { errorMessage } from '../../error-messages';
import { type LocalizedText, text } from '../../i18n';
import { reportFailure } from '../../diagnostics';
import {
  type Media,
  prepareErrorCodes,
  type Representation,
} from '../../shared/player/media-model';

/** The writable media signals the lease owns; the page only reads them. */
export interface MediaLeaseSink {
  media: { set(value: Representation | undefined): void };
  preparing: { set(value: boolean): void };
  loaded: { set(value: boolean): void };
  buffering: { set(value: boolean): void };
  error: { set(value: LocalizedText | undefined): void };
  qualities: { set(value: string[]): void };
  /** The stage should forget the old video element before a new source prepares. */
  onPending: () => void;
  /** The prepared representation is ready to bind to the current playback diagnostics session. */
  onReady?: (info: Media, revision: number) => void;
  /** Preparation failed before the video host loaded anything. */
  onPrepareFailed?: (reason: unknown) => void;
  /** The stage should show its controls after a preparation failure. */
  onFailed: () => void;
}

/**
 * The media preparation lease: one pending source at a time, an old revision ignoring every
 * late callback, and the last source released once. Failure copy and reporting live here, so
 * the page never decides what a preparation error means.
 */
export function createMediaLease(sink: MediaLeaseSink) {
  return playbackLease<Media>({
    pending() {
      sink.onPending();
      sink.media.set(undefined);
      sink.preparing.set(true);
      sink.loaded.set(false);
      sink.buffering.set(false);
      sink.error.set(undefined);
    },
    ready(info, revision) {
      sink.media.set({ info, revision });
      sink.qualities.set(info.qualities ?? []);
      sink.preparing.set(false);
      sink.buffering.set(true);
      sink.onReady?.(info, revision);
    },
    failed(reason) {
      const failure = reason instanceof CoreError ? reason : undefined;
      const status = failure?.status;
      console.warn('播放准备失败', {
        status: status !== undefined && Number.isInteger(status) && status >= 100 && status <= 599
          ? status
          : undefined,
        code: failure && prepareErrorCodes.has(failure.code)
          ? failure.code
          : 'PLAYBACK_UNKNOWN_ERROR',
      });
      reportFailure('playback', '准备播放', reason);
      sink.preparing.set(false);
      sink.error.set(
        reason instanceof CoreError && reason.status === 501
          ? text('player.unsupported')
          : errorMessage(reason, 'errors.operation.playback'),
      );
      sink.onFailed();
      sink.onPrepareFailed?.(reason);
    },
    release(info) {
      void info
        .release()
        .catch(() =>
          console.warn('Playback resource release failed; core idle expiry remains active')
        );
    },
  });
}
