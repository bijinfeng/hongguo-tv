import { cleanup, effect, host, type ImageAsset, signal, Text, untracked, View } from 'nsh';
import { setLocale } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import { configureTransport } from '../../core-client/src/index';
import { createDesktopStore } from '../src/desktop/navigation';
import { AppRoot } from '../src/shared/AppRoot';
import { NativeApp as NativeCore, startupErrorText } from '../src/NativeApp';
import { resolveText } from '../src/i18n';
import { progressSession } from '../src/playback';
import { NativeApp } from './TargetApp';

import type { NativeSession } from '../../core-client/src/native';
import type { ProductTarget } from '../../ui/src/index';

/** Synthetic lifecycle fixture, never a product entry or installed-business acceptance. */
export function NativeStartupFixture(props: { logoMark: ImageAsset; target?: ProductTarget }) {
  if (host.params.scenario === 'drain') return <StoreDrainFixture />;
  // The Web host's system locale follows the browser, so fixtures name the device language.
  if (host.params.locale === 'en' || host.params.locale === 'zh') {
    const locale = host.params.locale;
    effect(() => setLocale(locale));
    cleanup(() => setLocale(null));
  }
  const target: ProductTarget = props.target
    ?? (host.params.target === 'tv'
      ? 'tv'
      : host.params.target === 'mobile'
      ? 'mobile'
      : 'desktop');
  const events = signal<string[]>([]);
  const shown = signal(true);
  const pending = signal(false);
  const scenario = host.params.scenario;
  const record = (value: string) => events.update((all) => [...all, value]);
  let attempts = 0;
  let finish: (() => void) | undefined;
  let failDelayed: (() => void) | undefined;
  if (scenario === 'delayed-failure') {
    cleanup(host.on('startup-fail', () => {
      failDelayed?.();
      failDelayed = undefined;
    }));
  }
  let finishDrain = () => {};
  const drainGate = new Promise<void>((resolve) => {
    finishDrain = () => resolve();
  });
  const session = (): NativeSession => ({
    origin: () => 'http://127.0.0.1:18765',
    start(path) {
      record(path);
      return {
        result: async () =>
          JSON.stringify({
            status: path === '/api/v1/account' ? 501 : 200,
            body: path === '/api/v1/account'
              ? { ok: false, code: 'CORE_NOT_IMPLEMENTED', error: '此功能尚未开放' }
              : { ok: true, data: { favorites: [], entries: [], owner_id: '' } },
          }),
        accept() {},
        cancel() {},
        dispose() {},
      };
    },
    close: () => record('closed'),
    dispose: () => record('session-disposed'),
  });
  const openCore = async () => {
    attempts += 1;
    record('opened');
    if ((scenario === 'failure' || scenario === 'bootstrap-contract') && attempts === 1) {
      throw new Error(
        JSON.stringify({
          status: 500,
          body: { code: 'LIBRARY_STORAGE_UNAVAILABLE', error: '观看记录暂时无法读取，请重试' },
        }),
      );
    }
    if (scenario === 'delayed-failure' && attempts === 1) {
      return new Promise<NativeSession>((_resolve, reject) => {
        failDelayed = () =>
          reject(
            new Error(
              JSON.stringify({
                status: 500,
                body: {
                  code: 'LIBRARY_STORAGE_UNAVAILABLE',
                  error: '观看记录暂时无法读取，请重试',
                },
              }),
            ),
          );
      });
    }
    if (scenario === 'late') {
      pending.set(true);
      return new Promise<NativeSession>((resolve) => {
        finish = () => resolve(session());
      });
    }
    return session();
  };
  return (
    <View class='flex-1 bg-background'>
      <If when={host.params.presentation !== true}>
        <View class='flex-row gap-3 p-4'>
          <Button variant='outline' onPress={() => shown.set(false)} accessibilityLabel='移除应用'>
            {'移除应用'}
          </Button>
          <Button
            variant='outline'
            disabled={!pending()}
            onPress={() => {
              finish?.();
              pending.set(false);
            }}
            accessibilityLabel='完成启动'
          >
            {'完成启动'}
          </Button>
          <If when={scenario === 'bootstrap-contract'}>
            <Button variant='outline' onPress={finishDrain} accessibilityLabel='完成关闭'>
              {'完成关闭'}
            </Button>
          </If>
        </View>
        <Text testID='native-events'>{events().join('|') || 'none'}</Text>
        <If when={scenario === 'bootstrap-contract'}>
          <Text testID='native-close-counts'>
            {`closed:${events().filter((event) => event === 'closed').length} · disposed:${
              events().filter((event) => event === 'session-disposed').length
            }`}
          </Text>
        </If>
      </If>
      <If when={shown()}>
        {() => (
          <If
            when={scenario === 'bootstrap-contract'}
            else={
              <NativeApp
                target={target}
                logoMark={props.logoMark}
                runtime={scenario === 'http-preview'
                  ? { mode: 'http-preview', coreOrigin: 'http://127.0.0.1:18997' }
                  : { mode: scenario === 'invalid' ? 'unknown' : 'native' }}
                openCore={openCore}
              />
            }
          >
            <NativeCore
              logoMark={props.logoMark}
              runtime={{ mode: 'native' }}
              openCore={openCore}
              renderStartup={(state) => (
                <View testID='bootstrap-startup'>
                  <Text>
                    {state.loading() ? '正在打开…' : resolveText(startupErrorText(state.error()))}
                  </Text>
                  <If when={!state.loading() && !!state.error()}>
                    <Button onPress={state.retry} accessibilityLabel='重试'>{'重试'}</Button>
                  </If>
                </View>
              )}
              renderApp={(app) => (
                <AppRoot
                  {...app}
                  createStore={(options) => {
                    record('store-created');
                    return createDesktopStore(options);
                  }}
                  onReady={() => {
                    record('ready');
                    app.onReady?.();
                  }}
                  onShutdown={(drained) => {
                    record('draining');
                    app.onShutdown?.(Promise.all([drained, drainGate]).then(() => {}));
                  }}
                  render={(store) => (
                    <View testID='bootstrap-ready'>
                      <Text>{`library:${store.library.state()}`}</Text>
                    </View>
                  )}
                />
              )}
            />
          </If>
        )}
      </If>
    </View>
  );
}

/** Real store/progress queue under a retained owner; transport commits are controlled by the test. */
function StoreDrainFixture() {
  const events = signal<string[]>([]);
  const shown = signal(true);
  let finish: (() => void) | undefined;
  const record = (value: string) => events.update((all) => [...all, value]);
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    request(path, _signal, body) {
      if (path === '/api/v1/library/session') {
        return Promise.resolve({ session_id: 'a'.repeat(32) });
      }
      if (!body) {
        return Promise.resolve({
          favorites: [],
          entries: [],
          owner_id: '',
          logged_in: false,
          sync: { state: 'local', pending: 0 },
        });
      }
      const position = (body as { position: number }).position;
      record(`writing-${position}`);
      return new Promise((resolve) => {
        finish = () => {
          record(`committed-${position}`);
          resolve({
            session_id: 'a'.repeat(32),
            operation_id: new URL(path, 'http://fixture').searchParams.get('operation_id'),
            outcome: { status: 'committed', library: { favorites: [], entries: [], owner_id: '' } },
          });
        };
      });
    },
  });
  function Watching() {
    const store = createDesktopStore();
    const drama = { series_id: '11', title: '合成短剧', intro: '', cover: '' };
    const episode = { index: 1, video_id: '22', locked: false };
    const progress = progressSession((position, duration, completed) => {
      void store.save(drama, episode, position, duration, completed);
    });
    store.registerPlayerCheckpoint(progress.save);
    let started = false;
    effect(() => {
      if (started || store.library.state() !== 'ready') return;
      started = true;
      untracked(() => {
        // Begin viewing with a confirmed owner; the earlier write still blocks the final checkpoint.
        void store.save(drama, episode, 1, 60);
        progress.update(5, 60, true);
      });
    });
    cleanup(() => {
      void store.shutdown().finally(() => record('closed'));
    });
    return <Text>正在观看</Text>;
  }
  return (
    <View class='flex-1 bg-background'>
      <Button
        variant='outline'
        onPress={() => {
          configureTransport({
            mediaOrigin: 'http://127.0.0.1:18766',
            request: async () => {
              record('foreign');
              return {};
            },
          });
          shown.set(false);
        }}
        accessibilityLabel='移除应用'
      >
        {'移除应用'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          const next = finish;
          finish = undefined;
          next?.();
        }}
        accessibilityLabel='完成写入'
      >
        {'完成写入'}
      </Button>
      <Text>{events().join('|')}</Text>
      <If when={shown()}>{() => <Watching />}</If>
    </View>
  );
}
