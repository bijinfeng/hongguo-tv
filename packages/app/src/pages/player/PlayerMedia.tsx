import type { AudioSession, JSX } from 'nsh';
import type { PlaybackSession } from '../../shared/player/session';
import { MediaView, type MediaViewProps } from './media';

/** A revision-keyed host binding; the caller owns the frame and picture fitting. */
export function PlayerMedia(props: {
  session: PlaybackSession;
  audioSession: AudioSession;
  fit?: 'contain' | 'cover' | 'fill';
  renderer?: (props: MediaViewProps) => JSX.Element;
}) {
  const Renderer = props.renderer ?? MediaView;
  return (
    <Each
      of={props.session.media() ? [props.session.media()!] : []}
      key={(value) => value.revision}
    >
      {(value) => (
        <Renderer
          representation={value()}
          paused={props.session.paused() || !props.session.playbackAllowed()
            || !!props.session.error()}
          audioSession={props.audioSession}
          volume={props.session.volume()}
          rate={props.session.rate()}
          fit={props.fit}
          current={props.session.current}
          onRef={props.session.mediaEvents.onRef}
          onLoad={props.session.mediaEvents.onLoad}
          onProgress={props.session.mediaEvents.onProgress}
          onBuffer={props.session.mediaEvents.onBuffer}
          onError={props.session.mediaEvents.onError}
          onEnd={props.session.mediaEvents.onEnd}
        />
      )}
    </Each>
  );
}
