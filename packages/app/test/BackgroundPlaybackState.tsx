import {
  configureTransport,
  type Drama,
  type Episode,
  type Library,
} from '../../core-client/src/index';
import { Button } from 'nsh-ui';
import { effect, host, signal, Text, untracked, View } from 'nsh';
import { Player as DesktopPlayer } from '../src/desktop/Player';
import { Player as TvPlayer } from '../src/tv/Player';
import type { MediaViewProps } from '../src/pages/player/media';
import { PlayerMedia } from '../src/pages/player/PlayerMedia';
import { createPlaybackSession } from '../src/shared/player/session';
import type { TargetStoreOptions } from '../src/store';
import { createDesktopStore } from '../src/desktop/navigation';
import { DesktopPresentationContext } from '../src/desktop/presentation';
import { createTvStore } from '../src/tv/navigation';
import { TvPresentationContext } from '../src/tv/presentation';
import { createMobileStore } from '../src/mobile/navigation';
import { MobilePresentationContext } from '../src/mobile/presentation';

export function BackgroundPlaybackStateFixture() {
  const target = host?.params?.target === 'tv'
    ? 'tv'
    : host?.params?.target === 'mobile'
    ? 'mobile'
    : 'desktop';
  const available = host?.params?.supported !== false;
  const preparing = host?.params?.preparing === true;
  const calls = signal<string[]>([]);
  const present = signal(true);
  const updateState = signal('waiting');
  const library = signal<Library>({ owner_id: '', favorites: [], entries: [] });
  const drama: Drama = {
    series_id: '123',
    title: '后台播放边界',
    cover: '',
    intro: '',
    episode_count: 2,
    episodes: [
      { index: 1, video_id: '456', locked: false },
      { index: 2, video_id: '457', locked: false },
    ],
  };
  const finish = signal<(() => void) | undefined>(undefined);
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18997',
    request(path, _abort, body) {
      const url = new URL(path, 'http://fixture');
      if (url.pathname === '/api/v1/play/info') {
        calls.update((items) => [...items, `prepare:${url.searchParams.get('vid')}`]);
        const value = {
          path: '/minireel-proxy/media/' + 'a'.repeat(64),
          vid: url.searchParams.get('vid'),
        };
        if (preparing) return new Promise((resolve) => finish.set(() => resolve(value)));
        return Promise.resolve(value);
      }
      if (url.pathname === '/api/v1/play/release') {
        calls.update((items) => [...items, 'release']);
        return Promise.resolve({ released: true });
      }
      if (url.pathname === '/api/v1/library/session') {
        return Promise.resolve({ session_id: 'a'.repeat(32) });
      }
      if (url.pathname === '/api/v1/library') return Promise.resolve(library());
      if (url.pathname === '/api/v1/account') {
        return Promise.resolve({
          logged_in: false,
          owner_id: '',
          sync: { state: 'local', pending: 0 },
        });
      }
      if (body && typeof body === 'object' && 'action' in body && body.action === 'progress') {
        const progress = body as unknown as Library['entries'][number];
        library.set({ ...library(), entries: [{ ...progress, last_played_at: 1 }] });
        return Promise.resolve({
          session_id: 'a'.repeat(32),
          operation_id: url.searchParams.get('operation_id'),
          outcome: { status: 'committed', library: library() },
        });
      }
      return Promise.resolve({ items: [], providers: [], guesses: [], boards: [] });
    },
  });
  const options: TargetStoreOptions = {
    subscribePlayerCommands: (receive) => host?.on('player-command', receive) ?? (() => {}),
  };
  // Only the selected branch creates a store; the session and target UI share that same owner.
  const desktopStore = target === 'desktop' ? createDesktopStore(options) : undefined;
  const tvStore = target === 'tv' ? createTvStore(options) : undefined;
  const mobileStore = target === 'mobile' ? createMobileStore(options) : undefined;
  const store = (desktopStore ?? tvStore ?? mobileStore)!;
  let media: MediaViewProps | undefined;
  let time = 0;
  const audioSession = signal('default');
  const MediaFixture = (props: MediaViewProps) => {
    media = props;
    audioSession.set(props.audioSession);
    return <Text testID='background-media'>{props.paused ? 'paused' : 'playing'}</Text>;
  };
  const SessionFixture = (props: { drama: Drama; episode: Episode }) => {
    const session = createPlaybackSession({
      ...props,
      store,
      active: present,
      backgroundPlaybackAvailable: false,
      onPlay: (drama, episode, backgroundContinuation) => {
        store.nav.replace({ name: 'player', drama, episode, backgroundContinuation });
      },
    });
    return <PlayerMedia session={session} audioSession='default' renderer={MediaFixture} />;
  };
  effect(() => {
    if (store.settings.loaded()) untracked(() => store.play(drama, drama.episodes![0]));
  });
  return (
    <DesktopPresentationContext.Provider value={desktopStore?.presentation}>
      <TvPresentationContext.Provider value={tvStore?.presentation}>
        <MobilePresentationContext.Provider value={mobileStore?.presentation}>
          <View class='flex-1' onTouchStartCapture={store.noteFocusIntent}>
            <Text testID='background-calls'>{calls().join(',')}</Text>
            <Text testID='background-history'>history:{JSON.stringify(library().entries)}</Text>
            <Text testID='background-audio-session'>{audioSession()}</Text>
            <Text>update:{updateState()}</Text>
            <Button
              testID='background-update'
              onPress={() => {
                void store.prepareUpdate().then(
                  () => updateState.set('ready'),
                  () => updateState.set('failed'),
                );
              }}
            >
              准备更新
            </Button>
            <Button testID='background-load' onPress={() => media?.onLoad({ duration: 60 })}>
              加载媒体
            </Button>
            <Button
              testID='background-progress'
              onPress={() => {
                time += 10;
                media?.onProgress(time, 60);
              }}
            >
              前进媒体
            </Button>
            <Button testID='background-frozen' onPress={() => media?.onProgress(time, 60)}>
              冻结样本
            </Button>
            <Button testID='background-buffer' onPress={() => media?.onBuffer(true)}>
              开始缓冲
            </Button>
            <Button testID='background-buffered' onPress={() => media?.onBuffer(false)}>
              结束缓冲
            </Button>
            <Button testID='background-end' onPress={() => media?.onEnd()}>结束媒体</Button>
            <Button
              testID='background-error'
              onPress={() =>
                media?.onError(
                  { code: 'ERR_ACCESS_DENIED', message: 'fixture' },
                  media.representation.revision,
                )}
            >
              媒体失败
            </Button>
            <Button
              testID='background-recoverable-error'
              onPress={() => media?.onError({ message: 'fixture' }, media.representation.revision)}
            >
              自动重试错误
            </Button>
            <Button testID='background-finish' onPress={() => finish()?.()}>完成准备</Button>
            <Button
              testID='background-disable'
              onPress={() => store.settings.setBackgroundPlayback(false)}
            >
              关闭偏好
            </Button>
            <Button testID='background-leave' onPress={() => present.set(false)}>离开播放器</Button>
            <Each
              of={store.nav.routes().filter((route) => route.name === 'player')}
              key={(route) => route.name === 'player' ? route.episode.video_id : route.name}
            >
              {(route) => (
                <If when={route().name === 'player'}>
                  {() => {
                    const value = route();
                    if (value.name !== 'player') return null;
                    return (
                      <If
                        when={host.params.sessionOnly === true}
                        else={
                          <If
                            when={target === 'tv'}
                            else={
                              <DesktopPlayer
                                drama={value.drama}
                                episode={value.episode}
                                store={store}
                                active={present()}
                                backgroundPlaybackAvailable={available}
                                backgroundContinuation={value.backgroundContinuation}
                                mediaRenderer={MediaFixture}
                              />
                            }
                          >
                            <TvPlayer
                              drama={value.drama}
                              episode={value.episode}
                              store={store}
                              active={present()}
                              mediaRenderer={MediaFixture}
                            />
                          </If>
                        }
                      >
                        <SessionFixture drama={value.drama} episode={value.episode} />
                      </If>
                    );
                  }}
                </If>
              )}
            </Each>
          </View>
        </MobilePresentationContext.Provider>
      </TvPresentationContext.Provider>
    </DesktopPresentationContext.Provider>
  );
}
