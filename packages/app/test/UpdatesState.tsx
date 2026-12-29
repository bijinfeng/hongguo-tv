import { cleanup, effect, host, Scroll, signal, Text, untracked, View } from 'nsh';
import { Button } from 'nsh-ui';
import { configureTransport, type HistoryChange } from '../../core-client/src/index';
import { AppRoot } from '../src/shared/AppRoot';
import type { Store } from '../src/store';
import { createDesktopStore } from '../src/desktop/navigation';
import { DesktopPresentationContext } from '../src/desktop/presentation';
import { createTvStore } from '../src/tv/navigation';
import { TvPresentationContext, useTvPresentation } from '../src/tv/presentation';
import { canPromptUpdate } from '../src/updates-flow';
import {
  type AppUpdate,
  createUpdates,
  type InstallState,
  type UpdateAdapter,
  type Updates,
} from '../src/updates';
import { SettingsUpdates as DesktopSettingsUpdates } from '../src/desktop/settings/updates';
import { SettingsUpdates as TvSettingsUpdates } from '../src/tv/settings/updates';
import { SettingsAbout } from '../src/desktop/settings/about';
import { UpdateDialog } from '../src/tv/UpdateDialog';
import { UpdateInlineActions } from '../src/desktop/UpdateInline';
import { Sidebar } from '../src/desktop/Sidebar';

function createUpdateAdapterFixture(desktop: boolean, params: typeof host.params) {
  const events = signal<string[]>([]);
  const log = (value: string) => events.update((all) => [...all, value]);
  // Backend events can finish under the real modal; fixture buttons are never pressed through it.
  const hostEventTimers = new Set<ReturnType<typeof setTimeout>>();
  const scheduleHostEvent = (event: string, delay: number, run: () => void) => {
    const timer = setTimeout(() => {
      hostEventTimers.delete(timer);
      log(event);
      run();
    }, delay);
    hostEventTimers.add(timer);
  };
  cleanup(() => {
    for (const timer of hostEventTimers) clearTimeout(timer);
    hostEventTimers.clear();
  });
  let resolveCheck: (value: AppUpdate | null) => void = () => {};
  let rejectCheck: () => void = () => {};
  let resolveDownload: () => void = () => {};
  let rejectDownload: () => void = () => {};
  let progress: (received: number, total?: number) => void = () => {};
  const progressCallbacks: ((received: number, total?: number) => void)[] = [];
  let failSave = true;
  let permissionGranted = false;
  let installStarted = false;
  let installed = false;
  const updated = params.announcement === true || params.updated === true;
  let announcementSeen = params.announcementSeen === true;
  const example = {
    version: '1.1.0',
    size: 128 * 1048576,
    canInstall: true,
    notes:
      '## 本版更新\n\n### 播放体验\n\n- 修复播放恢复与选集体验。\n\n### 安装与更新\n\n- 提升下载稳定性。\n',
  };
  if (params.longNotes === true) {
    const extra = Array.from(
      { length: 10 },
      (_, index) => `### 补充说明 ${index + 1}\n\n- 修复问题并提升稳定性。\n`,
    ).join('\n');
    example.notes = `${example.notes}\n${extra}`;
  }
  let check = 0;
  let initialized = false;
  const adapter: UpdateAdapter = {
    async initialize() {
      if (params.initializeFailure && !initialized) {
        initialized = true;
        throw new Error('初始化失败');
      }
      return {
        version: updated ? '1.1.0' : '1.0.0',
        supported: !params.unsupported,
        ready: params.ready === true,
        installed: updated || params.installed === true,
        interrupted: params.interrupted === true,
        update: params.ready ? example : undefined,
        announcement: params.announcement === true
          ? { version: '1.1.0', notes: example.notes, seen: announcementSeen }
          : undefined,
      };
    },
    check() {
      log(`check-${++check}`);
      if (params.presentation) return Promise.resolve(example);
      return new Promise((resolve, reject) => {
        resolveCheck = resolve;
        rejectCheck = () => reject(new Error('检查失败'));
      });
    },
    download(receive) {
      log('download');
      if (params.presentation) {
        receive(32 * 1048576, example.size);
        if (params.downloadError) {
          return Promise.reject(new Error('更新下载中断，请检查网络后重试'));
        }
        return new Promise<void>((resolve) => setTimeout(resolve, 2000));
      }
      progress = receive;
      progressCallbacks.push(receive);
      return new Promise((resolve, reject) => {
        resolveDownload = resolve;
        rejectDownload = () => reject(new Error('下载已取消'));
        if (params.timedHostEvents === true) {
          scheduleHostEvent('host-download-complete', 400, () => {
            receive(1024, 1024);
            resolve();
          });
        }
      });
    },
    cancel: params.presentation && !params.tv
      ? undefined
      : () => {
        log('cancel');
        if (!params.cancelResolves) rejectDownload();
      },
    async install(): Promise<InstallState> {
      log('install');
      if (params.installFailure) throw new Error('更新包验证失败，请重新下载');
      if (desktop) return 'staged';
      if (!permissionGranted) return 'permission';
      installStarted = true;
      if (params.timedHostEvents === true) {
        scheduleHostEvent('host-version-matched', 1000, () => {
          installed = true;
        });
      }
      return 'installing';
    },
    ...(desktop
      ? {
        async restart(): Promise<InstallState> {
          log('restart');
          if (params.restartFailure) throw new Error('立即重启失败，更新仍会在退出应用后完成');
          return 'installing';
        },
      }
      : {}),
    async installationState(): Promise<InstallState> {
      if (desktop) return installed ? 'success' : 'installing';
      if (!permissionGranted) return 'permission';
      if (installed) return 'success';
      return installStarted ? 'installing' : 'ready';
    },
    async openPermission() {
      log('permission');
      if (params.timedHostEvents === true) {
        scheduleHostEvent('host-permission-granted', 250, () => {
          permissionGranted = true;
        });
      }
    },
    async openRelease() {
      log('release');
    },
    async markAnnouncementSeen(version) {
      log(`review-${version}`);
      announcementSeen = true;
    },
    dispose() {
      log('dispose');
    },
  };
  return {
    adapter,
    events,
    log,
    async prepare() {
      log('save');
      if (failSave) throw new Error('保存失败');
    },
    controls: {
      completeCheck() {
        resolveCheck({
          version: '1.1.0',
          size: 1024,
          canInstall: true,
          notes: '修复播放体验',
        });
      },
      manualUpdate() {
        resolveCheck({ version: '1.1.0', canInstall: false });
      },
      rejectCheck() {
        rejectCheck();
      },
      completeDownload() {
        resolveDownload();
      },
      lateProgress() {
        progressCallbacks[0]?.(9999, 99999);
      },
      progress() {
        progress(512, 1024);
      },
      allowSave() {
        failSave = false;
      },
      grantPermission() {
        permissionGranted = true;
      },
      matchVersion() {
        installed = true;
      },
    },
  };
}

function configureFixtureTransport() {
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    async request<T>(): Promise<T> {
      return {} as T;
    },
  });
}

/** The same surface the desktop Settings About tab renders, with a real settings store. */
function AboutUpdatesFixture(props: { updates: Updates; store: Store }) {
  return (
    <SettingsAbout
      updates={props.updates}
      updateAction={<UpdateInlineActions updates={props.updates} />}
      updateSettings={<DesktopSettingsUpdates store={props.store} updates={props.updates} />}
    />
  );
}

/** Deferred host operations exercise the production controller without an update server. */
export function UpdatesStateFixture() {
  if (host.params.saving) return <SaveFixture />;
  if (host.params.appRoot) return <UpdatesAppRootFixture />;
  const visible = signal(true);
  const fixture = createUpdateAdapterFixture(host.params.desktop === true, host.params);
  configureFixtureTransport();
  const tv = host.params.tv === true;
  const desktopStore = tv ? undefined : createDesktopStore();
  const tvStore = tv ? createTvStore() : undefined;
  const store = (desktopStore ?? tvStore)!;
  // A fixture-supplied timing overrides the store only for the presentation check.
  const contentTiming = () =>
    host.params.contentTiming === 'off'
      ? 'off'
      : host.params.contentTiming === 'before'
      ? 'before'
      : host.params.contentTiming === 'after'
      ? 'after'
      : store.settings.updateContentTiming();
  const updates = createUpdates(fixture.adapter, fixture.prepare, {
    updateContentTiming: contentTiming,
  });
  // The native screenshot host opens at available; keep that presentation fixture check-only.
  if (host.params.presentation) {
    effect(() => {
      if (updates.phase() === 'idle') untracked(() => void updates.check());
    });
  }
  return (
    <DesktopPresentationContext.Provider value={desktopStore?.presentation}>
      <TvPresentationContext.Provider value={tvStore?.presentation}>
        <View class='flex-1 bg-background'>
          <If when={!host.params.presentation}>
            <Text testID='state'>{`phase:${updates.phase()}`}</Text>
            <Text>{`bytes:${updates.received()}`}</Text>
            <Text>{fixture.events().join(',')}</Text>
            <View class='flex-row flex-wrap gap-2'>
              <Button
                variant='outline'
                onPress={() => fixture.controls.completeCheck()}
                accessibilityLabel='完成检查'
              >
                {'完成检查'}
              </Button>
              <Button
                variant='outline'
                onPress={() => fixture.controls.manualUpdate()}
                accessibilityLabel='手动更新'
              >
                {'手动更新'}
              </Button>
              <Button
                variant='outline'
                onPress={() => fixture.controls.rejectCheck()}
                accessibilityLabel='检查失败'
              >
                {'检查失败'}
              </Button>
              <Button
                variant='outline'
                onPress={() => {
                  void updates.check();
                }}
                accessibilityLabel='重复检查'
              >
                {'重复检查'}
              </Button>
              <Button
                variant='outline'
                onPress={() => fixture.controls.completeDownload()}
                accessibilityLabel='完成下载'
              >
                {'完成下载'}
              </Button>
              <Button
                variant='outline'
                onPress={() => fixture.controls.lateProgress()}
                accessibilityLabel='迟到进度'
              >
                {'迟到进度'}
              </Button>
              <Button
                variant='outline'
                onPress={() => fixture.controls.progress()}
                accessibilityLabel='下载进度'
              >
                {'下载进度'}
              </Button>
              <Button
                variant='outline'
                onPress={() => fixture.controls.allowSave()}
                accessibilityLabel='允许保存'
              >
                {'允许保存'}
              </Button>
              <Button
                variant='outline'
                onPress={() => fixture.controls.grantPermission()}
                accessibilityLabel='授权完成'
              >
                {'授权完成'}
              </Button>
              <Button
                variant='outline'
                onPress={() => fixture.controls.matchVersion()}
                accessibilityLabel='实际版本匹配'
              >
                {'实际版本匹配'}
              </Button>
              <Button
                variant='outline'
                onPress={() => visible.update((value) => !value)}
                accessibilityLabel='切换页面'
              >
                {'切换页面'}
              </Button>
            </View>
          </If>
          {/* TV renders the shared dialog; desktop renders the inline settings flow. */}
          <If
            when={host.params.tv === true}
            else={
              <Scroll
                testID='updates-settings-scroll'
                class='flex-1 min-h-0'
                contentStyle={{ padding: 40, alignItems: 'flex-start', gap: 24 }}
              >
                <View class='w-full gap-6' style={{ maxWidth: 800 }}>
                  <AboutUpdatesFixture updates={updates} store={store} />
                </View>
              </Scroll>
            }
          >
            {() => (
              <UpdateDialog updates={updates} open={visible()} onClose={() => visible.set(false)} />
            )}
          </If>
        </View>
      </TvPresentationContext.Provider>
    </DesktopPresentationContext.Provider>
  );
}

function UpdatesAppRootFixture() {
  configureFixtureTransport();
  const tv = host.params.tv === true;
  const fixture = createUpdateAdapterFixture(!tv, host.params);
  if (tv) {
    return (
      <AppRoot
        createStore={createTvStore}
        updates={fixture.adapter}
        logoMark={{ url: '', size: { width: 1, height: 1 } }}
        render={(store, updates) => (
          <TvPresentationContext.Provider value={store.presentation}>
            <UpdatesAppContent store={store} updates={updates!} fixture={fixture} tv />
          </TvPresentationContext.Provider>
        )}
      />
    );
  }
  return (
    <AppRoot
      createStore={createDesktopStore}
      updates={fixture.adapter}
      logoMark={{ url: '', size: { width: 1, height: 1 } }}
      render={(store, updates) => (
        <DesktopPresentationContext.Provider value={store.presentation}>
          <UpdatesAppContent store={store} updates={updates!} fixture={fixture} tv={false} />
        </DesktopPresentationContext.Provider>
      )}
    />
  );
}

/** Mirror the TV shell's prompt ownership without mounting a second business/update controller. */
function TvFixtureUpdateDialog(props: { updates: Updates }) {
  const presentation = useTvPresentation();
  effect(() => {
    if (!canPromptUpdate(props.updates.phase()) || presentation.updateDialogOpen()) return;
    presentation.promptUpdateDialog();
  });
  return (
    <UpdateDialog
      updates={props.updates}
      open={presentation.updateDialogOpen()}
      onClose={presentation.closeUpdateDialog}
    />
  );
}

function UpdatesAppContent(props: {
  store: Store;
  updates: Updates;
  fixture: ReturnType<typeof createUpdateAdapterFixture>;
  tv: boolean;
}) {
  cleanup(props.store.registerPlayerCheckpoint(() => props.fixture.log('save')));
  return (
    <View class='flex-1 flex-row bg-background'>
      <If when={host.params.sidebar === true}>
        <Sidebar store={props.store} updates={props.updates} />
      </If>
      <View class='flex-1 gap-3 p-6'>
        <Text testID='state'>{`phase:${props.updates.phase()}`}</Text>
        <Text testID='route'>
          {`${props.store.nav.routes().at(-1)?.name}:${
            (props.store.nav.routes().at(-1) as { panel?: string } | undefined)?.panel ?? ''
          }`}
        </Text>
        <Text testID='events'>{props.fixture.events().join(',')}</Text>
        <Text testID='auto-update'>{`auto:${props.store.settings.autoUpdate()}`}</Text>
        <If
          when={props.tv}
          else={<DesktopSettingsUpdates store={props.store} updates={props.updates} />}
        >
          {() => <TvSettingsUpdates store={props.store} />}
        </If>
        <If
          when={props.tv}
          else={<UpdateInlineActions updates={props.updates} />}
        >
          <TvFixtureUpdateDialog updates={props.updates} />
        </If>
        <View class='flex-row flex-wrap gap-2'>
          <Button
            variant='outline'
            onPress={() => props.fixture.controls.completeCheck()}
            accessibilityLabel='完成检查'
          >
            {'完成检查'}
          </Button>
          <Button
            variant='outline'
            onPress={() => props.fixture.controls.completeDownload()}
            accessibilityLabel='完成下载'
          >
            {'完成下载'}
          </Button>
          <Button
            variant='outline'
            onPress={() => props.fixture.controls.grantPermission()}
            accessibilityLabel='授权完成'
          >
            {'授权完成'}
          </Button>
          <Button
            variant='outline'
            onPress={() => props.fixture.controls.matchVersion()}
            accessibilityLabel='实际版本匹配'
          >
            {'实际版本匹配'}
          </Button>
        </View>
      </View>
    </View>
  );
}

function SaveFixture() {
  const events = signal<string[]>([]);
  const result = signal('waiting');
  let fail = true;
  configureTransport({
    mediaOrigin: 'http://127.0.0.1:18765',
    async request<T>(path: string, _abort?: AbortSignal, body?: unknown): Promise<T> {
      if (path === '/api/v1/library/session') return { session_id: 'a'.repeat(32) } as T;
      if (path.startsWith('/api/v1/library/operation?') && body) {
        const change = body as Extract<HistoryChange, { action: 'progress' }>;
        events.update((all) => [...all, `episode-${change.episode}`]);
        return {
          session_id: 'a'.repeat(32),
          operation_id: new URL(path, 'http://fixture').searchParams.get('operation_id'),
          outcome: fail
            ? { status: 'failed', code: 'LIBRARY_STORAGE_UNAVAILABLE', error: '合成写入失败' }
            : { status: 'committed', library: { favorites: [], entries: [], owner_id: '' } },
        } as T;
      }
      return {
        favorites: [],
        entries: [],
        owner_id: '',
        items: [],
        logged_in: false,
        sync: { state: 'local', pending: 0 },
      } as T;
    },
  });
  const store = createDesktopStore();
  const drama = { series_id: '123', title: '测试剧', cover: '', intro: '', episode_count: 2 };
  return (
    <View>
      <Text>{`save:${result()}`}</Text>
      <Text>{events().join(',')}</Text>
      <Text>{store.warning()}</Text>
      <Button
        variant='outline'
        onPress={() => {
          void store.save(drama, { index: 1, video_id: '1', locked: false }, 10, 100);
        }}
        accessibilityLabel='保存第一集'
      >
        {'保存第一集'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          void store.save(drama, { index: 2, video_id: '2', locked: false }, 20, 100);
        }}
        accessibilityLabel='保存第二集'
      >
        {'保存第二集'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          fail = false;
        }}
        accessibilityLabel='恢复写入'
      >
        {'恢复写入'}
      </Button>
      <Button
        variant='outline'
        onPress={() => {
          void store.prepareUpdate().then(
            () => result.set('prepared'),
            () => result.set('failed'),
          );
        }}
        accessibilityLabel='准备更新'
      >
        {'准备更新'}
      </Button>
    </View>
  );
}
