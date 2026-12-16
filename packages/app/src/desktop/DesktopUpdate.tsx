import { effect, Scroll, signal, Text, token, View } from 'nsh';
import { Icon } from 'nsh-icon';
import { ArrowUp, Check, RefreshCw } from 'nsh-icon-lucide';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from 'nsh-longbridge';
import { controlMetrics, formatDownloadBytes, radius, space, UiText } from '@hongguo/ui';
import {
  isUpdateBusy,
  updateCandidateLine,
  updatePrimaryAction,
  updateTitles,
} from '../updates-flow';
import { ReleaseNotes } from '../pages/updates/ReleaseNotes';

import type { UpdatePhase, Updates } from '../updates';

const operationPhases: readonly UpdatePhase[] = [
  'available',
  'downloading',
  'cancelling',
  'ready',
  'saving',
  'staging',
  'staged',
  'installing',
  'permission',
  'manual',
  'interrupted',
  'downloadError',
  'saveError',
  'installError',
];

const dialogLeads: Partial<Record<UpdatePhase, string>> = {
  available: '新版本已经找到，下载后会自动保存观看进度并准备安装。',
  downloading: '新版本正在下载。收起后仍会在后台继续，可以照常使用应用。',
  cancelling: '正在停止本次下载，当前应用不会受到影响。',
  ready: '更新包已经下载并校验。准备安装后，需要重启时由你确认。',
  saving: '更新包已下载完成，正在保存观看进度，无需操作。',
  staging: '观看进度已保存，正在准备安装包，无需操作。',
  staged: '更新已经准备好。立即重启即可完成更新；选择稍后，退出应用时也会自动安装。',
  installing: '正在完成安装。应用重新打开后，这里会显示本版更新内容。',
  permission: '需要在系统设置中允许安装应用，返回后会继续准备更新。',
  manual: '当前环境不能自动安装，可以前往 GitHub 发布页下载完整安装包。',
  interrupted: '之前准备的更新没有生效，当前仍是原版本。',
  downloadError: '更新没有下载完成，检查网络后可以重新下载。',
  saveError: '观看进度没有保存成功，已停止安装。重试前不会覆盖现有进度。',
  installError: '更新包没有通过检查或未能准备安装，可以重新下载后再试。',
};

const title = (state: Updates) => {
  const phase = state.phase();
  if (phase === 'available' && state.downloadCancelled()) return '已取消下载';
  if (phase === 'ready') return '下载完成';
  if (phase === 'staged') return '更新已就绪';
  return updateTitles[phase];
};

const lead = (state: Updates) => {
  const phase = state.phase();
  if (phase === 'available' && state.downloadCancelled())
    return '更新包没有下载完整。需要更新时可以重新下载，应用不会在后台继续。';
  return dialogLeads[phase] ?? '';
};

const percent = (state: Updates) => {
  const total = state.total();
  if (!total) return undefined;
  return Math.min(100, Math.max(0, Math.floor((state.received() / total) * 100)));
};

const progressText = (state: Updates) => {
  const value = percent(state);
  return value === undefined
    ? formatDownloadBytes(state.received(), state.total())
    : `已下载 ${value}%`;
};

const stateChip = (state: Updates) => {
  const phase = state.phase();
  if (phase === 'ready' || phase === 'saving' || phase === 'staging') return '准备中';
  if (phase === 'staged') return '待重启';
  if (phase === 'installing') return '正在安装';
  if (phase === 'available' && state.downloadCancelled()) return '未下载';
  return '';
};

function PreparingSteps(props: { phase: UpdatePhase }) {
  const steps = () => [
    { label: '下载并校验更新包', state: '已完成' },
    {
      label: '保存观看进度',
      state: props.phase === 'ready' ? '随后' : props.phase === 'saving' ? '进行中' : '已完成',
    },
    {
      label: '准备安装包',
      state: props.phase === 'staging' ? '进行中' : '随后',
    },
  ];
  return (
    <View class="gap-2">
      <UiText role="title">{'准备进度'}</UiText>
      <Each of={steps()} key={(step) => step.label}>
        {(step) => (
          <View class="flex-row items-center justify-between gap-4">
            <UiText role="body" tone={step().state === '随后' ? 'muted' : 'default'}>
              {step().label}
            </UiText>
            <UiText role="meta" tone="muted">
              {step().state}
            </UiText>
          </View>
        )}
      </Each>
    </View>
  );
}

function UpdateIcon(props: { state: Updates; onPress: () => void }) {
  const phase = () => props.state.phase();
  const done = () =>
    ['ready', 'saving', 'staging'].includes(phase()) ||
    (!operationPhases.includes(phase()) && (phase() === 'success' || !!props.state.announcement()));
  const attention = () =>
    ['interrupted', 'downloadError', 'saveError', 'installError'].includes(phase());
  const progress = () => {
    const value = percent(props.state);
    const angle = value === undefined ? 0 : value * 3.6;
    return {
      position: 'absolute' as const,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      pointerEvents: 'none' as const,
      borderRadius: radius('full'),
      backgroundImage: `conic-gradient(${token('primary')} ${angle}deg, ${token('border')} 0deg)`,
    };
  };
  return (
    <View style={{ width: 36, height: 36 }}>
      <If when={phase() === 'downloading' || phase() === 'cancelling'}>
        <View style={progress()} />
        <View
          class="bg-sidebar"
          style={{
            position: 'absolute',
            top: 2,
            right: 2,
            bottom: 2,
            left: 2,
            pointerEvents: 'none',
            borderRadius: radius('full'),
          }}
        />
      </If>
      <Button
        testID="desktop-update-entry"
        variant="ghost"
        size="md"
        style={{ width: 36, height: 36, paddingHorizontal: 0, borderRadius: radius('full') }}
        accessibilityLabel={entryLabel(props.state)}
        tooltip={entryLabel(props.state)}
        onPress={props.onPress}
      >
        <Icon
          icon={done() ? Check : attention() ? RefreshCw : ArrowUp}
          size={controlMetrics('md').iconSize}
        />
      </Button>
      <If when={phase() === 'staged'}>
        <View
          class="bg-primary"
          style={{
            position: 'absolute',
            top: 1,
            right: 1,
            width: 8,
            height: 8,
            pointerEvents: 'none',
            borderRadius: radius('full'),
          }}
        />
      </If>
    </View>
  );
}

function entryLabel(state: Updates): string {
  const phase = state.phase();
  if (phase === 'downloading' || phase === 'cancelling') return '打开下载中的更新';
  if (phase === 'staged') return '打开重启提示';
  if (['ready', 'saving', 'staging'].includes(phase)) return '查看更新准备状态';
  if (phase === 'success' || (!!state.announcement() && !operationPhases.includes(phase)))
    return '查看本版更新内容';
  return '打开更新提示';
}

/** One circular sidebar entry and one modal surface for every desktop update state. */
export function DesktopUpdate(props: { updates: Updates }) {
  const updates = props.updates;
  const open = signal(false);
  let promptedAnnouncement = '';
  let promptedRestart = '';
  effect(() => {
    const announcement = updates.announcement();
    if (announcement && !announcement.seen && promptedAnnouncement !== announcement.version) {
      promptedAnnouncement = announcement.version;
      open.set(true);
    }
    const version = updates.update()?.version ?? updates.version();
    if (updates.phase() === 'staged' && promptedRestart !== version) {
      promptedRestart = version;
      open.set(true);
    }
  });
  const announcementView = () =>
    updates.phase() === 'success' ||
    (!!updates.announcement() && !operationPhases.includes(updates.phase()));
  const visible = () => !!updates.announcement() || operationPhases.includes(updates.phase());
  const close = () => {
    const announcement = updates.announcement();
    const reviewing = announcementView() ? announcement : undefined;
    open.set(false);
    if (reviewing) void updates.reviewAnnouncement(reviewing.version);
  };
  const primary = () => {
    const phase = updates.phase();
    if (phase === 'staged') {
      return {
        label: '立即重启',
        variant: 'primary' as const,
        run: () => void updates.restart(),
      };
    }
    if (phase === 'available' && updates.downloadCancelled()) {
      return {
        label: '重新下载',
        variant: 'primary' as const,
        run: () => void updates.download(),
      };
    }
    if (phase === 'installError') {
      return {
        label: '重新下载',
        variant: 'primary' as const,
        run: () => void updates.redownload(),
      };
    }
    return updatePrimaryAction(phase, false);
  };
  const announcedVersion = () => updates.announcement()?.version ?? updates.version();
  const notes = () => updates.update()?.notes ?? updates.announcement()?.notes;
  const busy = () => isUpdateBusy(updates.phase());
  const closeLabel = () =>
    busy() ? '隐藏' : ['available', 'ready', 'staged'].includes(updates.phase()) ? '稍后' : '关闭';
  const attention = () =>
    ['interrupted', 'downloadError', 'saveError', 'installError'].includes(updates.phase());
  return (
    <>
      <If when={visible()}>
        <UpdateIcon state={updates} onPress={() => open.set(!open())} />
      </If>
      <Dialog
        open={open()}
        accessibilityLabel="应用更新"
        onOpenChange={(event) => {
          if (!event.open) close();
        }}
      >
        <DialogContent showCloseButton={true}>
          <If when={announcementView()}>
            <DialogHeader testID="desktop-update-announcement">
              <DialogTitle>
                <Text>{'更新完成'}</Text>
              </DialogTitle>
            </DialogHeader>
            <Scroll class="flex-auto" contentClass="gap-4">
              <UiText role="meta" tone="muted">
                {`红果短剧 ${announcedVersion()} · 已安装`}
              </UiText>
              <UiText role="body" tone="muted">
                {'新版本已经安装完成。以下是这次更新值得注意的变化。'}
              </UiText>
              <If when={!!notes()}>
                <ReleaseNotes notes={notes()} />
              </If>
              <If when={!notes()}>
                <UiText role="body" tone="muted">
                  {'此版本未附更新说明。'}
                </UiText>
              </If>
            </Scroll>
            <DialogFooter>
              <View class="flex-row justify-end" style={{ gap: space('sm') }}>
                <Button variant="ghost" onPress={close} accessibilityLabel="稍后再看">
                  {'稍后再看'}
                </Button>
                <Button variant="default" onPress={close} accessibilityLabel="开始使用">
                  {'开始使用'}
                </Button>
              </View>
            </DialogFooter>
          </If>
          <If when={!announcementView()}>
            <DialogHeader testID="desktop-update-dialog">
              <View class="flex-row items-center" style={{ gap: space('md') }}>
                <View
                  class="border border-border bg-muted"
                  style={{
                    width: 36,
                    height: 36,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: radius('full'),
                  }}
                >
                  <Icon
                    icon={attention() ? RefreshCw : ArrowUp}
                    size={controlMetrics('md').iconSize}
                  />
                </View>
                <View class="min-w-0 flex-1">
                  <UiText role="meta" tone="muted">
                    {'自动更新'}
                  </UiText>
                  <DialogTitle>
                    <Text>{title(updates)}</Text>
                  </DialogTitle>
                </View>
              </View>
            </DialogHeader>
            <Scroll class="flex-auto" contentClass="gap-4">
              <UiText role="meta" tone="muted">
                {updateCandidateLine(updates.update())}
              </UiText>
              <UiText role="body" tone="muted">
                {lead(updates)}
              </UiText>
              <If when={!!updates.update()}>
                <View
                  class="flex-row flex-wrap items-center justify-between gap-3 border-t border-b border-border"
                  style={{ paddingVertical: space('md') }}
                >
                  <View class="min-w-0">
                    <UiText role="title">{updates.update()?.version}</UiText>
                    <If when={updates.update()?.size}>
                      <UiText role="meta" tone="muted">
                        {`${(updates.update()!.size! / 1048576).toFixed(1)} MB`}
                      </UiText>
                    </If>
                  </View>
                  <View class="flex-row items-center" style={{ gap: space('md') }}>
                    <If
                      when={updates.phase() === 'downloading' || updates.phase() === 'cancelling'}
                    >
                      <UiText role="numeric" tone="muted" testID="desktop-update-progress">
                        {progressText(updates)}
                      </UiText>
                    </If>
                    <If when={updates.phase() === 'downloading' && updates.canCancel}>
                      <Button
                        variant="ghost"
                        size="sm"
                        testID="desktop-update-cancel"
                        onPress={updates.cancel}
                        accessibilityLabel="取消下载"
                      >
                        {'取消下载'}
                      </Button>
                    </If>
                    <If
                      when={['ready', 'saving', 'staging', 'staged', 'installing'].includes(
                        updates.phase(),
                      )}
                    >
                      <UiText role="numeric" tone="muted">
                        {'已下载 100%'}
                      </UiText>
                    </If>
                    <If when={!!stateChip(updates)}>
                      <View
                        class="border border-border bg-muted"
                        style={{
                          paddingHorizontal: space('sm'),
                          paddingVertical: space('xxs'),
                          borderRadius: radius('full'),
                        }}
                      >
                        <UiText role="caption" tone="muted">
                          {stateChip(updates)}
                        </UiText>
                      </View>
                    </If>
                  </View>
                </View>
              </If>
              <If
                when={
                  updates.phase() === 'ready' ||
                  updates.phase() === 'saving' ||
                  updates.phase() === 'staging'
                }
              >
                <PreparingSteps phase={updates.phase()} />
              </If>
              <If when={updates.error()}>
                <UiText role="body" tone="error">
                  {updates.error()}
                </UiText>
              </If>
              <If when={!!notes() && !['cancelling'].includes(updates.phase())}>
                <ReleaseNotes notes={notes()} />
              </If>
            </Scroll>
            <DialogFooter>
              <View class="flex-row justify-end" style={{ gap: space('sm') }}>
                <Button variant="ghost" onPress={close} accessibilityLabel={closeLabel()}>
                  {closeLabel()}
                </Button>
                <If when={!!primary()}>
                  <Button
                    variant={primary()?.variant === 'primary' ? 'default' : 'ghost'}
                    testID="desktop-update-primary"
                    onPress={() => primary()?.run(updates)}
                    accessibilityLabel={primary()?.label}
                  >
                    {primary()?.label}
                  </Button>
                </If>
              </View>
            </DialogFooter>
          </If>
        </DialogContent>
      </Dialog>
    </>
  );
}
