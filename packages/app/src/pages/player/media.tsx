import { type AudioSession, Video, type VideoHostProps, type VideoRef } from 'nsh';
import { controlMetrics, space } from '../../../../ui/src/index';
import type { play } from '../../../../core-client/src/index';

export type Media = Awaited<ReturnType<typeof play>>;
export type Representation = { info: Media; revision: number };
export type VideoFailure = Parameters<NonNullable<VideoHostProps['onError']>>[0];

/** Failures the client could not prepare; the stage shows the reason instead of a media error. */
export const prepareErrorCodes = new Set([
  'INVALID_PLAYBACK_QUERY',
  'UNSUPPORTED_CONTENT_TYPE',
  'PLAYBACK_ACCESS_DENIED',
  'PLAYBACK_IDENTITY_MISMATCH',
  'PLAYBACK_INVALID_MODEL',
  'PLAYBACK_INVALID_MEDIA',
  'PLAYBACK_MEDIA_TOO_LARGE',
  'PLAYBACK_MEDIA_CHANGED',
  'PLAYBACK_STORAGE_FAILED',
  'PLAYBACK_SOURCE_EMPTY',
  'PLAYBACK_UNSUPPORTED_MEDIA',
  'PLAYBACK_UNSUPPORTED_MEDIA_KIND',
  'PLAYBACK_QUALITY_UNAVAILABLE',
  'PLAYBACK_TIMEOUT',
  'PLAYBACK_UPSTREAM_UNAVAILABLE',
  'PLAYBACK_CONFIGURATION_ERROR',
  'PLAYBACK_RESOURCE_EXPIRED',
  'PLAYBACK_CAPACITY_REACHED',
  'CORE_RESPONSE_INVALID',
  'CORE_REQUEST_FAILED',
  'CORE_NOT_IMPLEMENTED',
]);

export const videoErrorCodes = new Set([
  'ERR_ACCESS_DENIED',
  'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM',
]);

/** The failure mark matches the empty-state ring: one control plus one large space. */
export const failureMarkSide = () => controlMetrics().height + space('lg');

/** Bounds the centered overlay copy so a long failure sentence wraps instead of spanning the stage. */
export const overlayMeasure = 420;

/** One keyed representation; callbacks retain their owner even after a new source wins. */
export type MediaViewProps = {
  representation: Representation;
  paused: boolean;
  audioSession: AudioSession;
  volume: number;
  rate: number;
  /** Picture fitting for the phone stage: original contain, cover crop, or stretch fill. */
  fit?: 'contain' | 'cover' | 'fill';
  current: (revision: number) => boolean;
  onRef: (value: VideoRef) => void;
  onLoad: (info: { duration: number; width?: number; height?: number }) => void;
  onProgress: (position: number, duration: number) => void;
  onBuffer: (value: boolean) => void;
  onError: (failure: VideoFailure, revision: number) => void;
  onEnd: () => void;
};

export function MediaView(props: MediaViewProps) {
  const revision = props.representation.revision;
  return (
    <Video
      testID='player-video'
      src={props.representation.info.url}
      ref={props.onRef}
      paused={props.paused}
      audioSession={props.audioSession}
      volume={props.volume}
      rate={props.rate}
      controls={false}
      progressUpdateInterval={1000}
      class='absolute inset-0'
      style={{ objectFit: props.fit ?? 'contain' }}
      onLoad={({ duration, size }) => {
        if (props.current(revision)) {
          props.onLoad({ duration, width: size?.width, height: size?.height });
        }
      }}
      onProgress={({ currentTime, duration }) => {
        if (props.current(revision)) props.onProgress(currentTime, duration);
      }}
      onBuffer={({ isBuffering }) => {
        if (props.current(revision)) props.onBuffer(isBuffering);
      }}
      onError={(failure) => {
        if (props.current(revision)) props.onError(failure, revision);
      }}
      onEnd={() => {
        if (props.current(revision)) props.onEnd();
      }}
    />
  );
}
