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
} from 'nsh-ui';
import {
  controlMetrics,
  radius,
  scrollFade,
  space,
  textLineHeight,
  textSize,
  UiText,
} from '../../../ui/src/desktop';
import { updateTitles } from '../updates-flow';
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

const title = (state: Updates) => {
  const phase = state.phase();
  if (phase === 'available' && state.downloadCancelled()) {
    return t('updates.title.cancelledDownload');
  }
  // A downloaded or staged update is one click from restarting; name the action, not a status.
  if (phase === 'ready') return t('updates.action.installAndRestart');
  if (phase === 'staged') {
    return state.error() ? updateTitles.staged : t('updates.action.restartUpdate');
  }
  return updateTitles[phase];
};

const percent = (state: Updates) => {
  const total = state.total();
  if (!total) return undefined;
  return Math.min(100, Math.max(0, Math.floor((state.received() / total) * 100)));
};

// The release notes scroll inside a bounded body so a long changelog never
// stretches the announcement to the full window height; a short window still wins.
const dialogBodyClass = 'flex-auto max-h-[400px]';

function UpdateBadge(props: { state: Updates }) {
  const phase = () => props.state.phase();
  const side = () => controlMetrics('md').iconSize;
  const ring = () => phase() === 'downloading' || phase() === 'cancelling';
  const done = () => ['saving', 'staging'].includes(phase());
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
      <If when={phase() === 'staged' || phase() === 'ready'}>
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

/**
 * One full-width sidebar status row for an in-flight update and the one-time completed
 * announcement. The row opens the update controls in Settings > About.
 */
export function DesktopUpdate(props: { updates: Updates; onOpenUpdates: () => void }) {
  const updates = props.updates;
  const announcementOpen = signal(false);
  let promptedAnnouncement = '';
  effect(() => {
    const announcement = updates.announcement();
    const timing = updates.contentTiming();
    if (timing !== 'after') {
      // "Off" and "before" never raise the completed announcement.
      if (announcementOpen()) queueMicrotask(() => announcementOpen.set(false));
      promptedAnnouncement = '';
      return;
    }
    if (
      announcement
      && !announcement.seen
      && promptedAnnouncement !== announcement.version
    ) {
      promptedAnnouncement = announcement.version;
      queueMicrotask(() => {
        if (updates.contentTiming() === 'after') announcementOpen.set(true);
      });
    }
  });
  // The rail carries operations only: a finished install and its release notes belong to the
  // one-time announcement, so no check-mark entry is left behind after a restart.
  const visible = () => operationPhases.includes(updates.phase());
  // Download and staging are already done here: the row itself completes the update in one
  // press, and only states without an immediate action open Settings > About.
  const pressEntry = () => {
    const phase = updates.phase();
    if (updates.canRestart && !updates.error()) {
      if (phase === 'ready') {
        void updates.install();
        return;
      }
      if (phase === 'staged') {
        void updates.restart();
        return;
      }
    }
    props.onOpenUpdates();
  };
  const closeAnnouncement = () => {
    const announcement = updates.announcement();
    announcementOpen.set(false);
    if (announcement) void updates.reviewAnnouncement(announcement.version);
  };
  const announcedVersion = () => updates.announcement()?.version ?? updates.version();
  const notes = () => updates.announcement()?.notes;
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
          accessibilityLabel={title(updates)}
          tooltip={<Tooltip>{title(updates)}</Tooltip>}
          onPress={pressEntry}
        >
          <UpdateBadge state={updates} />
          {title(updates)}
        </Button>
      </If>
      <Dialog
        open={announcementOpen()}
        accessibilityLabel={t('updates.announcement.title')}
        onOpenChange={(event) => {
          if (!event.open) closeAnnouncement();
        }}
      >
        <DialogContent showCloseButton={true}>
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
            <If when={!!notes()}>
              <ReleaseNotes notes={notes()} hideHeading />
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
                onPress={closeAnnouncement}
                accessibilityLabel={t('updates.action.reviewLater')}
              >
                {t('updates.action.reviewLater')}
              </Button>
              <Button
                variant='default'
                onPress={closeAnnouncement}
                accessibilityLabel={t('updates.action.startUsing')}
              >
                {t('updates.action.startUsing')}
              </Button>
            </View>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </View>
  );
}
