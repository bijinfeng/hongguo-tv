import { type AudioSession, Video, type VideoRef } from 'nsh';
import type { Representation, VideoFailure } from '../../shared/player/media-model';
export { prepareErrorCodes, videoErrorCodes } from '../../shared/player/media-model';
export type { Media, Representation, VideoFailure } from '../../shared/player/media-model';
import { controlMetrics, space } from '../../../../ui/src/index';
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
