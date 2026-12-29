import { effect, type KeyEvent, signal, Text, token, View } from 'nsh';
import { t, type TranslationKey } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import {
  space,
  textLineHeight,
  textSize,
  textWeight,
  UiText,
  useErrorToast,
} from '../../../../ui/src/desktop';
import { type PlaybackShortcutAction, type PlaybackShortcutKey } from '../../settings';

import type { Store } from '../../store';

type Shortcut = {
  action: PlaybackShortcutAction;
  label: TranslationKey;
  description: TranslationKey;
};

const shortcutActions: Shortcut[] = [
  {
    action: 'toggle',
    label: 'settings.shortcuts.toggle',
    description: 'settings.shortcuts.toggleDescription',
  },
  {
    action: 'seekBack',
    label: 'settings.shortcuts.seekBack',
    description: 'settings.shortcuts.seekBackDescription',
  },
  {
    action: 'seekForward',
    label: 'settings.shortcuts.seekForward',
    description: 'settings.shortcuts.seekForwardDescription',
  },
  {
    action: 'reveal',
    label: 'settings.shortcuts.reveal',
    description: 'settings.shortcuts.revealDescription',
  },
];

const keyLabels: Record<PlaybackShortcutKey, TranslationKey> = {
  space: 'settings.shortcuts.key.space',
  left: 'settings.shortcuts.key.left',
  right: 'settings.shortcuts.key.right',
  tab: 'settings.shortcuts.key.tab',
  up: 'settings.shortcuts.key.up',
  down: 'settings.shortcuts.key.down',
};

function normalizeShortcutKey(value: string): PlaybackShortcutKey | undefined {
  return ({
    ' ': 'space',
    Space: 'space',
    Spacebar: 'space',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    ArrowUp: 'up',
    ArrowDown: 'down',
    Tab: 'tab',
  } as Record<string, PlaybackShortcutKey>)[value];
}

/** Each desktop shortcut owns its capture lifetime; committed keys remain in settings. */
function ShortcutCell(props: { store: Store; item: Shortcut; active?: () => boolean }) {
  const settings = props.store.settings;
  const current = () => settings.playbackShortcuts();
  const listening = signal(false);
  const conflict = signal(false);
  effect(() => {
    if (props.active?.() !== false) return;
    listening.set(false);
    conflict.set(false);
  });
  return (
    <View
      class='grow basis-64 min-w-0'
      style={{ paddingVertical: space('md'), paddingHorizontal: 0 }}
    >
      <View class='flex-row items-center justify-between' style={{ gap: space('md') }}>
        <View class='flex-1 min-w-0'>
          <Text
            style={{
              fontSize: textSize('body'),
              lineHeight: textLineHeight('body'),
              fontWeight: textWeight('body'),
              color: token('foreground'),
            }}
          >
            {t(props.item.label)}
          </Text>
          <UiText role='meta' tone={conflict() ? 'error' : 'muted'}>
            {conflict() ? t('settings.shortcuts.conflict') : t(props.item.description)}
          </UiText>
        </View>
        <View
          captureKeys={listening() && props.active?.() !== false ? 'all' : 'none'}
          onKeyDown={(event: KeyEvent) => {
            if (!listening() || props.active?.() === false) return;
            if (event.key === 'Escape') {
              listening.set(false);
              conflict.set(false);
              return;
            }
            const key = normalizeShortcutKey(event.key);
            if (!key) return;
            if (
              Object.entries(current()).some(([action, value]) =>
                action !== props.item.action && value === key
              )
            ) {
              conflict.set(true);
              return;
            }
            settings.setPlaybackShortcut(props.item.action, key);
            conflict.set(false);
            listening.set(false);
          }}
        >
          <Button
            variant='outline'
            size='sm'
            disabled={!settings.loaded()}
            testID={`settings-shortcut-value-${props.item.action}`}
            accessibilityLabel={listening()
              ? t('settings.shortcuts.pressKey')
              : t(keyLabels[current()[props.item.action]])}
            onPress={() => listening.update((value) => !value)}
          >
            {listening()
              ? t('settings.shortcuts.pressKey')
              : t(keyLabels[current()[props.item.action]])}
          </Button>
        </View>
      </View>
    </View>
  );
}

/** Desktop key editing and conflict feedback, with no remote input policy in shared code. */
export function PlaybackShortcuts(props: { store: Store; active?: () => boolean }) {
  const settings = props.store.settings;
  const rowError = () =>
    settings.failedKey() === 'playbackShortcuts' ? settings.error() : undefined;
  const toastErrors = useErrorToast(rowError, () => ({ title: t('settings.shortcuts.title') }));
  return (
    <View class='rounded-xl bg-surface-subtle' testID='settings-shortcuts-editor'>
      <View
        class='flex-row items-center justify-between'
        style={{ padding: space('md'), gap: space('md') }}
      >
        <View class='flex-1 min-w-0'>
          <Text
            style={{
              fontSize: textSize('body'),
              lineHeight: textLineHeight('body'),
              fontWeight: textWeight('body'),
              color: token('foreground'),
            }}
          >
            {t('settings.shortcuts.title')}
          </Text>
          <UiText role='meta' tone='muted'>{t('settings.shortcuts.description')}</UiText>
        </View>
        <Button
          variant='ghost'
          size='sm'
          testID='settings-shortcuts-reset'
          onPress={settings.resetPlaybackShortcuts}
          disabled={!settings.loaded()}
          accessibilityLabel={t('settings.shortcuts.reset')}
        >
          {t('settings.shortcuts.reset')}
        </Button>
      </View>
      <If when={rowError()}>
        <View
          class='flex-row flex-wrap items-center border-t border-border'
          style={{ padding: space('md'), gap: space('sm') }}
        >
          <If when={!toastErrors}>
            <UiText role='meta' tone='error'>{rowError()}</UiText>
          </If>
          <Button
            variant='ghost'
            size='sm'
            onPress={settings.retry}
            accessibilityLabel={t('settings.action.retrySave')}
          >
            {t('settings.action.retrySave')}
          </Button>
        </View>
      </If>
      <View class='border-t border-border' style={{ marginHorizontal: space('md') }} />
      <View>
        <Each
          of={[shortcutActions.slice(0, 2), shortcutActions.slice(2)]}
          key={(row) => row[0].action}
        >
          {(row, rowIndex) => (
            <>
              <View
                class='flex-row flex-wrap'
                style={{ marginHorizontal: space('md'), gap: space('md') }}
              >
                <Each of={row()} key={(item) => item.action}>
                  {(item) => (
                    <ShortcutCell store={props.store} item={item()} active={props.active} />
                  )}
                </Each>
              </View>
              <If when={rowIndex() === 0}>
                <View class='flex-row' style={{ marginHorizontal: space('md'), gap: space('md') }}>
                  <View class='flex-1 border-t border-border' />
                  <View class='flex-1 border-t border-border' />
                </View>
              </If>
            </>
          )}
        </Each>
      </View>
    </View>
  );
}
