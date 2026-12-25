import { effect, Scroll, signal, Text, token, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { ArrowUp, Check, RefreshCw } from 'nsh-icon-lucide';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Tooltip,
} from 'nsh-longbridge';
import {
  controlMetrics,
  formatDownloadBytes,
  radius,
  scrollFade,
  space,
  textLineHeight,
  textSize,
  UiText,
} from '../../../ui/src/index';
import { isUpdateBusy, updatePrimaryAction, updateTitles } from '../updates-flow';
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

const dialogLeads: Partial<Record<UpdatePhase, () => string>> = {
  available: () => t('updates.lead.available'),
  downloading: () => t('updates.lead.downloading'),
  cancelling: () => t('updates.lead.cancelling'),
  ready: () => t('updates.lead.ready'),
  saving: () => t('updates.lead.saving'),
  staging: () => t('updates.lead.staging'),
  staged: () => t('updates.lead.staged'),
  installing: () => t('updates.lead.installing'),
  permission: () => t('updates.lead.permission'),
  manual: () => t('updates.lead.manual'),
  interrupted: () => t('updates.lead.interrupted'),
  downloadError: () => t('updates.lead.downloadError'),
  saveError: () => t('updates.lead.saveError'),
  installError: () => t('updates.lead.installError'),
};

const title = (state: Updates) => {
  const phase = state.phase();
  if (phase === 'available' && state.downloadCancelled()) {
    return t('updates.title.cancelledDownload');
  }
  if (phase === 'ready') return t('updates.title.downloaded');
  if (phase === 'staged') return t('updates.title.staged');
  return updateTitles[phase];
};

const lead = (state: Updates) => {
  const phase = state.phase();
  if (phase === 'available' && state.downloadCancelled()) return t('updates.lead.cancelled');
  return dialogLeads[phase]?.() ?? '';
};

const percent = (state: Updates) => {
  const total = state.total();
  if (!total) return undefined;
  return Math.min(100, Math.max(0, Math.floor((state.received() / total) * 100)));
};

// The release notes scroll inside a bounded body so a long changelog never
// stretches the dialog to the full window height; a short window still wins.
const dialogBodyClass = 'flex-auto max-h-[400px]';

const progressText = (state: Updates) => {
  const value = percent(state);
  return value === undefined
    ? formatDownloadBytes(state.received(), state.total())
    : t('updates.progress.downloadedPercent', { percentage: value });
};

const stateChip = (state: Updates) => {
  const phase = state.phase();
  if (phase === 'ready' || phase === 'saving' || phase === 'staging') {
    return t('updates.chip.preparing');
  }
  if (phase === 'staged') return t('updates.chip.restartPending');
  if (phase === 'installing') return t('updates.chip.installing');
  if (phase === 'available' && state.downloadCancelled()) return t('updates.chip.notDownloaded');
  return '';
};

function PreparingSteps(props: { phase: UpdatePhase }) {
  const steps = () => {
    const phase = props.phase;
    return [
      {
        id: 'download',
        label: () => t('updates.step.downloadVerify'),
        state: () => t('updates.step.done'),
        muted: false,
      },
      {
        id: 'save',
        label: () => t('updates.step.saveProgress'),
        state: () =>
          phase === 'ready'
            ? t('updates.step.next')
            : phase === 'saving'
            ? t('updates.step.running')
            : t('updates.step.done'),
        muted: phase === 'ready',
      },
      {
        id: 'prepare',
        label: () => t('updates.step.preparePackage'),
        state: () => (phase === 'staging' ? t('updates.step.running') : t('updates.step.next')),
        muted: phase !== 'staging',
      },
    ];
  };
  return (
    <View class='gap-2'>
      <UiText role='title'>{t('updates.steps.title')}</UiText>
      <Each of={steps()} key={(step) => step.id}>
        {(step) => (
          <View class='flex-row items-center justify-between gap-4'>
            <UiText role='body' tone={step().muted ? 'muted' : 'default'}>
              {step().label()}
            </UiText>
            <UiText role='meta' tone='muted'>
              {step().state()}
            </UiText>
          </View>
        )}
      </Each>
    </View>
  );
}

function UpdateBadge(props: { state: Updates }) {
  const phase = () => props.state.phase();
  const side = () => controlMetrics('md').iconSize;
  const ring = () => phase() === 'downloading' || phase() === 'cancelling';
  const done = () => ['ready', 'saving', 'staging'].includes(phase());
  const attention = () =>
    ['interrupted', 'downloadError', 'saveError', 'installError'].includes(phase());
  const progress = () => {
    const value = percent(props.state);
    const angle = value === undefined ? 0 : value * 3.6;
    const radiusPx = side() / 2;
    return {
      position: 'absolute' as const,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      pointerEvents: 'none' as const,
      borderRadius: radius('full'),
      backgroundImage: `conic-gradient(${token('foreground')} ${angle}deg, ${
        token('border')
      } 0deg)`,
      // Hollow ring, so the row's own fill shows through the middle.
      maskImage: `radial-gradient(farthest-side, transparent ${radiusPx - 2}px, black ${
        radiusPx - 1
      }px)`,
    };
  };
  return (
    <View
      testID='desktop-update-badge'
      class='shrink-0 items-center justify-center'
      style={{
        width: side(),
        height: side(),
        position: 'relative',
      }}
    >
      <If when={ring()}>
        <View style={progress()} />
      </If>
      <View class='items-center justify-center' style={{ pointerEvents: 'none' }}>
        <Icon icon={done() ? Check : attention() ? RefreshCw : ArrowUp} size={ring() ? 10 : 12} />
      </View>
      <If when={phase() === 'staged'}>
        <View
          class='bg-primary'
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: 5,
            height: 5,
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
  if (phase === 'downloading' || phase === 'cancelling') return t('updates.entry.downloading');
  if (phase === 'staged') return t('updates.entry.restartPrompt');
  if (['ready', 'saving', 'staging'].includes(phase)) return t('updates.entry.preparation');
  return t('updates.entry.notice');
}

/** One full-width sidebar status row and one modal surface for every desktop update state. */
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
    updates.phase() === 'success'
    || (!!updates.announcement() && !operationPhases.includes(updates.phase()));
  // The rail carries operations only: a finished install and its release notes belong to the
  // one-time announcement, so no check-mark entry is left behind after a restart.
  const visible = () => operationPhases.includes(updates.phase());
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
        label: t('updates.action.restartNow'),
        variant: 'primary' as const,
        run: () => void updates.restart(),
      };
    }
    if (phase === 'available' && updates.downloadCancelled()) {
      return {
        label: t('updates.action.downloadAgain'),
        variant: 'primary' as const,
        run: () => void updates.download(),
      };
    }
    if (phase === 'installError') {
      return {
        label: t('updates.action.downloadAgain'),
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
    busy()
      ? t('updates.action.hide')
      : ['available', 'ready', 'staged'].includes(updates.phase())
      ? t('updates.action.later')
      : t('updates.action.close');
  return (
    <View
      class='w-full shrink-0'
      style={{ gap: 0, paddingBottom: visible() ? space('xs') : 0 }}
    >
      <If when={visible()}>
        <Button
          testID='desktop-update-entry'
          variant='ghost'
          size='md'
          class='w-full justify-start'
          style={{
            width: '100%',
            paddingLeft: space('xs'),
            paddingRight: space('xs'),
          }}
          labelClass='flex-1 min-w-0 text-left line-clamp-1'
          labelStyle={{
            fontSize: textSize('caption'),
            lineHeight: textLineHeight('caption'),
          }}
          accessibilityLabel={entryLabel(updates)}
          tooltip={<Tooltip>{entryLabel(updates)}</Tooltip>}
          onPress={() => open.set(!open())}
        >
          <UpdateBadge state={updates} />
          {title(updates)}
        </Button>
      </If>
      <Dialog
        open={open()}
        accessibilityLabel={t('updates.dialog.label')}
        onOpenChange={(event) => {
          if (!event.open) close();
        }}
      >
        <DialogContent showCloseButton={true}>
          <If when={announcementView()}>
            <DialogHeader testID='desktop-update-announcement'>
              <View class='min-w-0' style={{ gap: space('xxs') }}>
                <DialogTitle>
                  <Text>{t('updates.announcement.title')}</Text>
                </DialogTitle>
                <If when={!!announcedVersion()}>
                  <UiText role='meta' tone='muted'>
                    {t('updates.announcement.version', { version: announcedVersion() })}
                  </UiText>
                </If>
              </View>
            </DialogHeader>
            <Scroll
              testID='desktop-update-announcement-body'
              class={dialogBodyClass}
              contentClass='gap-4'
              fadingEdgeLength={scrollFade}
            >
              <UiText role='body' tone='muted'>
                {t('updates.announcement.body')}
              </UiText>
              <If when={!!notes()}>
                <ReleaseNotes notes={notes()} />
              </If>
              <If when={!notes()}>
                <UiText role='body' tone='muted'>
                  {t('updates.announcement.noNotes')}
                </UiText>
              </If>
            </Scroll>
            <DialogFooter>
              <View class='flex-row justify-end' style={{ gap: space('sm') }}>
                <Button
                  variant='ghost'
                  onPress={close}
                  accessibilityLabel={t('updates.action.reviewLater')}
                >
                  {t('updates.action.reviewLater')}
                </Button>
                <Button
                  variant='default'
                  onPress={close}
                  accessibilityLabel={t('updates.action.startUsing')}
                >
                  {t('updates.action.startUsing')}
                </Button>
              </View>
            </DialogFooter>
          </If>
          <If when={!announcementView()}>
            <DialogHeader testID='desktop-update-dialog'>
              <View class='min-w-0' style={{ gap: space('xxs') }}>
                <DialogTitle>
                  <Text>{title(updates)}</Text>
                </DialogTitle>
                <UiText role='meta' tone='muted'>
                  {t('updates.dialog.brandSubtitle')}
                </UiText>
              </View>
            </DialogHeader>
            <Scroll
              testID='desktop-update-dialog-body'
              class={dialogBodyClass}
              contentClass='gap-4'
              fadingEdgeLength={scrollFade}
            >
              <UiText role='body' tone='muted'>
                {lead(updates)}
              </UiText>
              <If when={!!updates.update()}>
                <View
                  class='flex-row flex-wrap items-center justify-between gap-3 border-t border-b border-border'
                  style={{ paddingVertical: space('md') }}
                >
                  <View class='min-w-0'>
                    <UiText role='title'>{updates.update()?.version}</UiText>
                    <If when={updates.update()?.size}>
                      <UiText role='meta' tone='muted'>
                        {`${(updates.update()!.size! / 1048576).toFixed(1)} MB`}
                      </UiText>
                    </If>
                  </View>
                  <View class='flex-row items-center' style={{ gap: space('md') }}>
                    <If
                      when={updates.phase() === 'downloading' || updates.phase() === 'cancelling'}
                    >
                      <UiText role='numeric' tone='muted' testID='desktop-update-progress'>
                        {progressText(updates)}
                      </UiText>
                    </If>
                    <If when={updates.phase() === 'downloading' && updates.canCancel}>
                      <Button
                        variant='ghost'
                        size='sm'
                        testID='desktop-update-cancel'
                        onPress={updates.cancel}
                        accessibilityLabel={t('updates.action.cancelDownload')}
                      >
                        {t('updates.action.cancelDownload')}
                      </Button>
                    </If>
                    <If
                      when={['ready', 'saving', 'staging', 'staged', 'installing'].includes(
                        updates.phase(),
                      )}
                    >
                      <UiText role='numeric' tone='muted'>
                        {t('updates.progress.downloadedPercent', { percentage: 100 })}
                      </UiText>
                    </If>
                    <If when={!!stateChip(updates)}>
                      <View
                        class='border border-border bg-muted'
                        style={{
                          paddingHorizontal: space('sm'),
                          paddingVertical: space('xxs'),
                          borderRadius: radius('full'),
                        }}
                      >
                        <UiText role='caption' tone='muted'>
                          {stateChip(updates)}
                        </UiText>
                      </View>
                    </If>
                  </View>
                </View>
              </If>
              <If
                when={updates.phase() === 'ready'
                  || updates.phase() === 'saving'
                  || updates.phase() === 'staging'}
              >
                <PreparingSteps phase={updates.phase()} />
              </If>
              <If when={updates.error()}>
                <UiText role='body' tone='error'>
                  {updates.error()}
                </UiText>
              </If>
              <If when={!!notes() && !['cancelling'].includes(updates.phase())}>
                <ReleaseNotes notes={notes()} />
              </If>
            </Scroll>
            <DialogFooter>
              <View class='flex-row justify-end' style={{ gap: space('sm') }}>
                <Button variant='ghost' onPress={close} accessibilityLabel={closeLabel()}>
                  {closeLabel()}
                </Button>
                <If when={!!primary()}>
                  <Button
                    variant={primary()?.variant === 'primary' ? 'default' : 'ghost'}
                    testID='desktop-update-primary'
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
    </View>
  );
}
