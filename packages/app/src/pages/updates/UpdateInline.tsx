import { cleanup, effect, View, type ViewRef, windowSize } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import {
  focusClass,
  formatDownloadBytes,
  space,
  UiText,
  useErrorToast,
} from '../../../../ui/src/index';
import {
  isUpdateBusy,
  updatePrimaryAction,
  updateSizeText,
  updateStatusCopy,
  updateTitles,
} from '../../updates-flow';
import { ReleaseNotes } from './ReleaseNotes';

import type { Updates } from '../../updates';

const errorPhases = ['checkError', 'downloadError', 'saveError', 'installError'];

function inlineStatus(state: Updates): string {
  // The row's own action carries these phases: "install and restart" once downloaded, and
  // "restart" once staged; a second line of status words would only repeat the button.
  if (state.phase() === 'staged' || state.phase() === 'ready') return '';
  if (state.phase() === 'downloading') {
    const received = state.received();
    const total = state.total();
    const percentage = total && total > 0
      ? Math.min(100, Math.floor((received / total) * 100))
      : undefined;
    const progress = formatDownloadBytes(received, total);
    return percentage === undefined
      ? t('updates.status.downloadingProgress', { progress })
      : t('updates.status.downloadingPercent', { percentage, progress });
  }
  return updateStatusCopy(state);
}

function inlineAction(state: Updates) {
  if (state.phase() === 'downloading' && state.canCancel) {
    return {
      label: t('updates.action.cancelDownload'),
      variant: 'quiet' as const,
      run: (current: Updates) => current.cancel(),
    };
  }
  if (isUpdateBusy(state.phase())) return undefined;
  return updatePrimaryAction(state.phase(), false, state.canRestart);
}

/**
 * The settings row's end side: status and one action stay adjacent. The status becomes live
 * byte progress while downloading and the action becomes cancel in place.
 */
export function UpdateInlineActions(props: { updates: Updates; focusGuard?: () => () => boolean }) {
  const state = props.updates;
  let primary: ViewRef | undefined;
  let wasBusy = isUpdateBusy(state.phase());
  let pendingFocus: (() => boolean) | undefined;
  let frame = 0;
  effect(() => {
    const busy = isUpdateBusy(state.phase());
    const finished = wasBusy && !busy;
    wasBusy = busy;
    if (!finished || !pendingFocus) return;
    const owns = pendingFocus;
    pendingFocus = undefined;
    frame = requestAnimationFrame(() => {
      if (owns()) primary?.focus();
    });
  });
  cleanup(() => cancelAnimationFrame(frame));
  const action = () => inlineAction(state);
  const label = () => action()?.label ?? updateTitles[state.phase()];
  const compact = () => windowSize().width < 640;
  return (
    <View
      class={compact() ? 'flex-col items-stretch' : 'flex-row items-center justify-end'}
      style={{ maxWidth: '100%', gap: space('sm') }}
    >
      <If when={!!inlineStatus(state)}>
        <View class={compact() ? 'w-full' : undefined}>
          <UiText
            role='meta'
            tone={errorPhases.includes(state.phase()) ? 'error' : 'muted'}
            align={compact() ? 'start' : 'end'}
            lines={compact() ? 0 : 1}
            testID='update-inline-status'
          >
            {inlineStatus(state)}
          </UiText>
        </View>
      </If>
      <If
        when={(state.phase() === 'downloading' && state.canCancel) || !isUpdateBusy(state.phase())}
      >
        <View class={compact() ? 'w-full' : undefined}>
          <Button
            testID={state.phase() === 'downloading'
              ? 'update-cancel-download'
              : 'navigation-primary-update'}
            ref={(ref) => {
              primary = ref;
            }}
            variant={action()?.variant === 'primary' ? 'default' : 'ghost'}
            class={`${compact() ? 'w-full' : ''} ${focusClass()}`}
            onPress={() => {
              const current = action();
              if (!current) return;
              pendingFocus = props.focusGuard?.() ?? (() => true);
              current.run(state);
            }}
            accessibilityLabel={label()}
          >
            {label()}
          </Button>
        </View>
      </If>
    </View>
  );
}

/**
 * The facts an update phase adds below the settings rows: phase explanation, errors, recovery
 * and release notes. The row owns status and the single primary action.
 */
export function UpdateInlineFacts(props: { updates: Updates }) {
  const state = props.updates;
  const toastErrors = useErrorToast(state.error);
  // "Before update" keeps the notes in About; "after" reserves them for the completed
  // announcement, and "off" hides them from both surfaces.
  const notes = () => state.contentTiming() === 'before' ? state.update()?.notes : undefined;
  const packageSize = () =>
    ['available', 'ready'].includes(state.phase()) && !!state.update()?.size;
  const visible = () =>
    ['downloading', 'cancelling', 'interrupted'].includes(state.phase())
    || (!toastErrors && !!state.error())
    || (state.phase() === 'installError' && !!state.update())
    || !!notes()
    || packageSize();
  return (
    <If when={visible()}>
      <View
        class='gap-4'
        style={{ paddingVertical: space('md'), paddingHorizontal: space('md') }}
        testID='update-inline-facts'
      >
        <If when={['downloading', 'cancelling'].includes(state.phase())}>
          <View class='gap-2'>
            <UiText role='title'>{t('updates.inline.downloadWillVerify')}</UiText>
            <UiText role='body' tone='muted'>
              {t('updates.inline.downloadBackgroundHint')}
            </UiText>
          </View>
        </If>
        <If when={!toastErrors && state.error()}>
          <UiText role='body' tone='error'>
            {state.error()}
          </UiText>
        </If>
        <If when={state.phase() === 'interrupted'}>
          <UiText role='meta' tone='muted'>
            {t('updates.inline.interruptedHint')}
          </UiText>
        </If>
        <If when={state.phase() === 'installError' && state.update()}>
          <View>
            <Button
              class={focusClass()}
              variant='ghost'
              size='sm'
              testID='update-redownload'
              onPress={() => void state.redownload()}
              accessibilityLabel={t('updates.action.downloadAgain')}
            >
              {t('updates.action.downloadAgain')}
            </Button>
          </View>
        </If>
        <If when={notes() || packageSize()}>
          <View class='flex-row flex-wrap items-start justify-between gap-4'>
            <If when={notes()}>
              <View class='flex-1 min-w-0 gap-2'>
                <ReleaseNotes notes={notes()} hideHeading />
              </View>
            </If>
            <If when={packageSize()}>
              <UiText role='meta' tone='muted'>
                {t('updates.inline.packageSize', { size: updateSizeText(state.update()!.size!) })}
              </UiText>
            </If>
          </View>
        </If>
      </View>
    </If>
  );
}
