import { cleanup, effect, token, View, windowSize, type ViewRef } from 'nsh';
import { Button, formatDownloadBytes, space, UiText, useErrorToast } from '@hongguo/ui';
import {
  isUpdateBusy,
  updatePrimaryAction,
  updateSizeText,
  updateStatusCopy,
  updateTitles,
} from '../../updates-flow';

import type { Updates } from '../../updates';

const errorPhases = ['checkError', 'downloadError', 'saveError', 'installError'];

function inlineStatus(state: Updates): string {
  if (state.phase() === 'downloading') {
    const received = state.received();
    const total = state.total();
    const percentage =
      total && total > 0 ? Math.min(100, Math.floor((received / total) * 100)) : undefined;
    const progress = formatDownloadBytes(received, total);
    return percentage === undefined
      ? `正在下载 · ${progress}`
      : `正在下载 ${percentage}% · ${progress}`;
  }
  return updateStatusCopy(state);
}

function inlineAction(state: Updates) {
  if (state.phase() === 'downloading' && state.canCancel) {
    return {
      label: '取消下载',
      variant: 'quiet' as const,
      run: (current: Updates) => current.cancel(),
    };
  }
  if (isUpdateBusy(state.phase())) return undefined;
  return updatePrimaryAction(state.phase(), false);
}

/**
 * The settings row's end side: a fixed status column and a fixed action column. The status
 * becomes live byte progress while downloading and the action becomes cancel in place.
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
      class={compact() ? 'flex-col items-stretch gap-2' : 'flex-row items-center justify-end gap-4'}
      style={{ maxWidth: '100%' }}
    >
      <View
        class={compact() ? 'w-full' : 'flex-row justify-end'}
        style={compact() ? undefined : { width: 220, minWidth: 220 }}
      >
        <UiText
          role="meta"
          tone={errorPhases.includes(state.phase()) ? 'error' : 'muted'}
          align={compact() ? 'start' : 'end'}
          lines={compact() ? 0 : 1}
          testID="update-inline-status"
        >
          {inlineStatus(state)}
        </UiText>
      </View>
      <View
        class={compact() ? 'w-full' : 'flex-row justify-end'}
        style={compact() ? undefined : { minWidth: 112 }}
      >
        <If
          when={
            (state.phase() === 'downloading' && state.canCancel) || !isUpdateBusy(state.phase())
          }
        >
          <Button
            testID={
              state.phase() === 'downloading'
                ? 'update-cancel-download'
                : 'navigation-primary-update'
            }
            ref={(ref) => {
              primary = ref;
            }}
            variant={action()?.variant === 'primary' ? 'default' : 'ghost'}
            class={compact() ? 'w-full' : undefined}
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
        </If>
      </View>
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
  const visible = () =>
    ['downloading', 'cancelling', 'staged', 'interrupted'].includes(state.phase()) ||
    (!toastErrors && !!state.error()) ||
    (state.phase() === 'installError' && !!state.update()) ||
    !!state.update()?.notes ||
    (['available', 'ready'].includes(state.phase()) && !!state.update()?.size);
  return (
    <If when={visible()}>
      <View
        class="gap-4 border-b last:border-b-0"
        style={{ paddingVertical: space('md'), borderBottomColor: token('divider-subtle') }}
        testID="update-inline-facts"
      >
        <If when={['downloading', 'cancelling'].includes(state.phase())}>
          <View class="gap-2">
            <UiText role="title">下载完成后自动校验</UiText>
            <UiText role="body" tone="muted">
              可继续使用应用，下载会在后台进行。
            </UiText>
          </View>
        </If>
        <If when={!toastErrors && state.error()}>
          <UiText role="body" tone="error">
            {state.error()}
          </UiText>
        </If>
        <If when={state.phase() === 'staged'}>
          <UiText role="meta" tone="muted">
            更新已校验；退出应用时安装，下次打开即为新版本。
          </UiText>
        </If>
        <If when={state.phase() === 'interrupted'}>
          <UiText role="meta" tone="muted">
            之前准备的更新未能安装，当前仍是原版本。
          </UiText>
        </If>
        <If when={state.phase() === 'installError' && state.update()}>
          <View>
            <Button
              variant="ghost"
              size="sm"
              testID="update-redownload"
              onPress={() => void state.redownload()}
              accessibilityLabel="重新下载"
            >
              {'重新下载'}
            </Button>
          </View>
        </If>
        <If
          when={
            state.update()?.notes ||
            (['available', 'ready'].includes(state.phase()) && state.update()?.size)
          }
        >
          <View class="flex-row flex-wrap items-start justify-between gap-4">
            <If when={state.update()?.notes}>
              <View class="flex-1 min-w-0 gap-2">
                <UiText role="title">本版更新</UiText>
                <UiText role="body" tone="muted">
                  {state.update()?.notes}
                </UiText>
              </View>
            </If>
            <If when={['available', 'ready'].includes(state.phase()) && state.update()?.size}>
              <UiText role="meta" tone="muted">
                {`安装包 ${updateSizeText(state.update()!.size!)}`}
              </UiText>
            </If>
          </View>
        </If>
      </View>
    </If>
  );
}
