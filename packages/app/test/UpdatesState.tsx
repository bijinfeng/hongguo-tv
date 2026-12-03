import { Text, View, signal, host } from 'nsh';
import { Button, SettingsRow } from '@hongguo/ui';
import { configureTransport, type HistoryChange } from '@hongguo/core-client';
import { createStore } from '../src/store';
import { createUpdates, type AppUpdate, type InstallState } from '../src/updates';
import { isUpdateBusy, updateStatusCopy } from '../src/updates-flow';
import { UpdateDialog } from '../src/pages/updates/UpdateDialog';
import { UpdateInlineFacts, UpdatePrimaryButton } from '../src/pages/updates/UpdateInline';

/** Deferred host operations exercise the production controller without an update server. */
export function UpdatesStateFixture() {
  if (host.params.saving) return <SaveFixture />;
  const visible = signal(true);
  const events = signal<string[]>([]);
  const log = (value: string) => events.update((all) => [...all, value]);
  let resolveCheck: (value: AppUpdate | null) => void = () => {};
  let rejectCheck: () => void = () => {};
  let resolveDownload: () => void = () => {};
  let rejectDownload: () => void = () => {};
  let progress: (received: number, total?: number) => void = () => {};
  const progressCallbacks: ((received: number, total?: number) => void)[] = [];
  let failSave = true;
  let installState: InstallState = 'permission';
  const desktop = host.params.desktop === true;
  const example = {
    version: '1.1.0',
    size: 128 * 1048576,
    canInstall: true,
    notes: '修复播放恢复与选集体验，提升下载稳定性。',
  };
  let check = 0;
  let initialized = false;
  const updates = createUpdates(
    {
      async initialize() {
        if (host.params.initializeFailure && !initialized) {
          initialized = true;
          throw new Error('初始化失败');
        }
        return {
          version: '1.0.0',
          supported: !host.params.unsupported,
          ready: host.params.ready === true,
          installed: host.params.installed === true,
          interrupted: host.params.interrupted === true,
          update: host.params.ready ? example : undefined,
        };
      },
      check() {
        log(`check-${++check}`);
        if (host.params.presentation) return Promise.resolve(example);
        return new Promise((resolve, reject) => {
          resolveCheck = resolve;
          rejectCheck = () => reject(new Error('检查失败'));
        });
      },
      download(receive) {
        log('download');
        if (host.params.presentation) {
          receive(32 * 1048576, example.size);
          if (host.params.downloadError)
            return Promise.reject(new Error('更新下载中断，请检查网络后重试'));
          return new Promise<void>((resolve) => setTimeout(resolve, 2000));
        }
        progress = receive;
        progressCallbacks.push(receive);
        return new Promise((resolve, reject) => {
          resolveDownload = resolve;
          rejectDownload = () => reject(new Error('下载已取消'));
        });
      },
      cancel:
        host.params.presentation && !host.params.tv
          ? undefined
          : () => {
              log('cancel');
              rejectDownload();
            },
      async install() {
        log('install');
        if (host.params.installFailure) throw new Error('更新包验证失败，请重新下载');
        return desktop ? 'staged' : installState;
      },
      ...(desktop
        ? {
            async restart() {
              log('restart');
              if (host.params.restartFailure)
                throw new Error('立即重启失败，更新仍会在退出应用后完成');
              return 'installing' as InstallState;
            },
          }
        : {}),
      async installationState() {
        return installState;
      },
      async openPermission() {
        log('permission');
      },
      async openRelease() {
        log('release');
      },
      dispose() {
        log('dispose');
      },
    },
    async () => {
      log('save');
      if (failSave) throw new Error('保存失败');
    },
  );
  const versionText = () => {
    const version = updates.version();
    // While an operation runs, its title lives on the action button; the row keeps only the version.
    if (isUpdateBusy(updates.phase())) return version;
    return [version, updateStatusCopy(updates)].filter(Boolean).join(' · ');
  };
  return (
    <>
      <View class="flex-1 bg-background">
        <If when={!host.params.presentation}>
          <Text testID="state">{`phase:${updates.phase()}`}</Text>
          <Text>{`bytes:${updates.received()}`}</Text>
          <Text>{events().join(',')}</Text>
          <View class="flex-row flex-wrap gap-2">
            <Button
              variant="outline"

              onPress={() =>
                resolveCheck({
                  version: '1.1.0',
                  size: 1024,
                  canInstall: true,
                  notes: '修复播放体验',
                })
              }
              accessibilityLabel="完成检查"
            >
              {'完成检查'}
            </Button>
            <Button
              variant="outline"

              onPress={() => resolveCheck({ version: '1.1.0', canInstall: false })}
              accessibilityLabel="手动更新"
            >
              {'手动更新'}
            </Button>
            <Button variant="outline" onPress={() => rejectCheck()} accessibilityLabel="检查失败">
              {'检查失败'}
            </Button>
            <Button
              variant="outline"

              onPress={() => {
                void updates.check();
              }}
              accessibilityLabel="重复检查"
            >
              {'重复检查'}
            </Button>
            <Button
              variant="outline"
              onPress={() => resolveDownload()}
              accessibilityLabel="完成下载"
            >
              {'完成下载'}
            </Button>
            <Button
              variant="outline"

              onPress={() => progressCallbacks[0]?.(9999, 99999)}
              accessibilityLabel="迟到进度"
            >
              {'迟到进度'}
            </Button>
            <Button
              variant="outline"
              onPress={() => progress(512, 1024)}
              accessibilityLabel="下载进度"
            >
              {'下载进度'}
            </Button>
            <Button
              variant="outline"

              onPress={() => {
                failSave = false;
              }}
              accessibilityLabel="允许保存"
            >
              {'允许保存'}
            </Button>
            <Button
              variant="outline"

              onPress={() => {
                installState = 'ready';
              }}
              accessibilityLabel="授权完成"
            >
              {'授权完成'}
            </Button>
            <Button
              variant="outline"

              onPress={() => {
                installState = 'installing';
              }}
              accessibilityLabel="系统安装"
            >
              {'系统安装'}
            </Button>
            <Button
              variant="outline"

              onPress={() => {
                installState = 'success';
              }}
              accessibilityLabel="实际版本匹配"
            >
              {'实际版本匹配'}
            </Button>
            <Button
              variant="outline"

              onPress={() => visible.update((value) => !value)}
              accessibilityLabel="切换页面"
            >
              {'切换页面'}
            </Button>
          </View>
        </If>
        {/* TV renders the shared dialog; desktop renders the inline settings flow. */}
        <If
          when={host.params.tv === true}
          else={
            <View class="flex-1 items-start p-10">
              <View class="gap-6" style={{ maxWidth: 800 }}>
                <SettingsRow label="应用版本" value={versionText()} testID="fixture-version-row">
                  <UpdatePrimaryButton updates={updates} />
                </SettingsRow>
                <UpdateInlineFacts updates={updates} />
              </View>
            </View>
          }
        >
          {() => (
            <UpdateDialog updates={updates} open={visible()} onClose={() => visible.set(false)} />
          )}
        </If>
      </View>
    </>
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
  const store = createStore('desktop');
  const drama = { series_id: '123', title: '测试剧', cover: '', intro: '', episode_count: 2 };
  return (
    <View>
      <Text>{`save:${result()}`}</Text>
      <Text>{events().join(',')}</Text>
      <Text>{store.warning()}</Text>
      <Button
        variant="outline"

        onPress={() => {
          void store.save(drama, { index: 1, video_id: '1', locked: false }, 10, 100);
        }}
        accessibilityLabel="保存第一集"
      >
        {'保存第一集'}
      </Button>
      <Button
        variant="outline"

        onPress={() => {
          void store.save(drama, { index: 2, video_id: '2', locked: false }, 20, 100);
        }}
        accessibilityLabel="保存第二集"
      >
        {'保存第二集'}
      </Button>
      <Button
        variant="outline"

        onPress={() => {
          fail = false;
        }}
        accessibilityLabel="恢复写入"
      >
        {'恢复写入'}
      </Button>
      <Button
        variant="outline"

        onPress={() => {
          void store.prepareUpdate().then(
            () => result.set('prepared'),
            () => result.set('failed'),
          );
        }}
        accessibilityLabel="准备更新"
      >
        {'准备更新'}
      </Button>
    </View>
  );
}
