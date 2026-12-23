import { type KeyEvent, signal, Text, token, View } from 'nsh';
import { t, type TranslationKey } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import {
  focusClass,
  SettingsDivider,
  SettingsRow,
  SettingsSection,
  space,
  textLineHeight,
  textSize,
  textWeight,
  UiText,
  useErrorToast,
} from '../../../../ui/src/index';
import { type PlaybackShortcutAction, type PlaybackShortcutKey } from '../../settings';

import type { Store } from '../../store';

const shortcutActions: {
  action: PlaybackShortcutAction;
  label: TranslationKey;
  description: TranslationKey;
}[] = [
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

const shortcutKeys: PlaybackShortcutKey[] = [
  'space',
  'left',
  'right',
  'tab',
  'up',
  'down',
];

const keyLabels: Record<PlaybackShortcutKey, TranslationKey> = {
  space: 'settings.shortcuts.key.space',
  left: 'settings.shortcuts.key.left',
  right: 'settings.shortcuts.key.right',
  tab: 'settings.shortcuts.key.tab',
  up: 'settings.shortcuts.key.up',
  down: 'settings.shortcuts.key.down',
};

const tvShortcuts: {
  action: PlaybackShortcutAction;
  label: TranslationKey;
  value: TranslationKey;
}[] = [
  {
    action: 'toggle',
    label: 'settings.shortcuts.toggle',
    value: 'settings.shortcuts.tvPlayPause',
  },
  {
    action: 'seekBack',
    label: 'settings.shortcuts.seekBack',
    value: 'settings.shortcuts.tvRewind',
  },
  {
    action: 'seekForward',
    label: 'settings.shortcuts.seekForward',
    value: 'settings.shortcuts.tvFastForward',
  },
  { action: 'reveal', label: 'settings.shortcuts.reveal', value: 'settings.shortcuts.tvDown' },
];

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

function shortcutKeyAvailable(
  action: PlaybackShortcutAction,
  key: PlaybackShortcutKey,
  current: Record<PlaybackShortcutAction, PlaybackShortcutKey>,
) {
  return !Object.entries(current).some(
    ([candidate, value]) => candidate !== action && value === key,
  );
}

export function PlaybackShortcuts(props: { store: Store }) {
  const settings = props.store.settings;
  const desktop = () => props.store.target === 'desktop';
  const rowError = () =>
    settings.failedKey() === 'playbackShortcuts' ? settings.error() : undefined;
  const toastErrors = useErrorToast(
    rowError,
    () => ({ title: t('settings.shortcuts.title') }),
  );
  const renderShortcutCell = (item: (typeof shortcutActions)[number]) => {
    const current = () => settings.playbackShortcuts();
    const listening = signal(false);
    const conflict = signal(false);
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
              {t(item.label)}
            </Text>
            <UiText role='meta' tone={conflict() ? 'error' : 'muted'}>
              {conflict() ? t('settings.shortcuts.conflict') : t(item.description)}
            </UiText>
          </View>
          <View
            captureKeys={listening() ? 'all' : 'none'}
            onKeyDown={(event: KeyEvent) => {
              if (!listening()) return;
              const value = normalizeShortcutKey(event.key);
              if (!value || !shortcutKeys.includes(value)) return;
              if (shortcutKeyAvailable(item.action, value, current())) {
                settings.setPlaybackShortcut(item.action, value);
                conflict.set(false);
                listening.set(false);
              } else {
                conflict.set(true);
              }
            }}
          >
            <Button
              class={focusClass('key')}
              variant='outline'
              size='sm'
              disabled={!settings.loaded()}
              testID={`settings-shortcut-value-${item.action}`}
              accessibilityLabel={listening()
                ? t('settings.shortcuts.pressKey')
                : t(keyLabels[current()[item.action]])}
              onPress={() => listening.update((value) => !value)}
            >
              {listening()
                ? t('settings.shortcuts.pressKey')
                : t(keyLabels[current()[item.action]])}
            </Button>
          </View>
        </View>
      </View>
    );
  };

  return (
    <>
      <If when={desktop()}>
        <View
          class='rounded-xl bg-surface-subtle'
          testID='settings-shortcuts-editor'
        >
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
              class={focusClass('action')}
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
                class={focusClass('action')}
                variant='ghost'
                size='sm'
                onPress={settings.retry}
                accessibilityLabel={t('settings.action.retrySave')}
              >
                {t('settings.action.retrySave')}
              </Button>
            </View>
          </If>
          <>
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
                        {(item) => renderShortcutCell(item())}
                      </Each>
                    </View>
                    <If when={rowIndex() === 0}>
                      <View
                        class='flex-row'
                        style={{ marginHorizontal: space('md'), gap: space('md') }}
                      >
                        <View class='flex-1 border-t border-border' />
                        <View class='flex-1 border-t border-border' />
                      </View>
                    </If>
                  </>
                )}
              </Each>
            </View>
          </>
        </View>
      </If>
      <If when={!desktop()}>
        <SettingsSection
          title={t('settings.shortcuts.title')}
          testID='settings-shortcuts-editor'
        >
          <SettingsRow
            label={t('settings.shortcuts.tvReadOnly')}
            description={t('settings.shortcuts.tvReadOnlyDescription')}
          />
          <Each of={tvShortcuts} key={(item) => item.action}>
            {(item) => (
              <>
                <SettingsDivider testID={`settings-shortcuts-${item().action}-divider`} />
                <SettingsRow label={t(item().label)} value={t(item().value)} />
              </>
            )}
          </Each>
        </SettingsSection>
      </If>
    </>
  );
}
