import { Scroll, View, fontScale, signal } from 'nsh';
import { Database, Download, Info, Monitor, Play, ShieldCheck, UserRound } from 'nsh-icon-lucide';
import {
  BackButton,
  CardControls,
  NavigationItem,
  Notice,
  SettingsPanels,
  UiText,
  space,
} from '@hongguo/ui';
import { diagnosticsAvailable } from '../diagnostics';
import { SettingsAccount } from './settings/account';
import { SettingsAppearance } from './settings/appearance';
import { SettingsDiagnostics } from './settings/diagnostics';
import { SettingsAbout } from './settings/about';
import { SettingsLocalData } from './settings/local-data';
import { SettingsPlayback } from './settings/playback';
import { SettingsUpdates } from './settings/updates';
import { desktopContentFrame } from '../shell/ContentColumn';

import type { Store } from '../store';
import type { Updates } from '../updates';

type SettingsPanel =
  | 'appearance'
  | 'playback'
  | 'account'
  | 'updates'
  | 'local-data'
  | 'diagnostics'
  | 'about';
const panels: { id: SettingsPanel; label: string; icon: string }[] = [
  { id: 'appearance', label: '外观', icon: Monitor },
  { id: 'playback', label: '播放', icon: Play },
  { id: 'account', label: '账号', icon: UserRound },
  { id: 'updates', label: '应用更新', icon: Download },
  { id: 'local-data', label: '本机数据', icon: Database },
  { id: 'diagnostics', label: '诊断数据', icon: ShieldCheck },
  { id: 'about', label: '关于', icon: Info },
];

/** TV modules keep their controls in a bounded content pane; preference state stays in the store. */
export function SettingsPage(props: { store: Store; updates?: Updates; tv: boolean }) {
  const panel = signal<SettingsPanel>('appearance');
  const readingAbout = () => props.tv && panel() === 'about';
  return (
    <View
      testID="settings-page"
      class="flex-1 min-h-0"
      style={props.tv ? { gap: space('md') } : desktopContentFrame({ gap: space('md') })}
    >
      <View style={{ gap: props.tv ? undefined : space('xs') }}>
        <BackButton
          testID="settings-back"
          label={props.store.backLabel()}
          onPress={props.store.back}
        />
        <If when={!props.tv}>
          <UiText role="page">设置</UiText>
        </If>
      </View>
      <If when={props.store.settings.error() && !props.store.settings.failedKey()}>
        <Notice
          error
          message={props.store.settings.error()}
          retry={props.store.settings.retry}
          testID="settings-save-error"
        />
      </If>
      <View
        class={props.tv ? 'flex-1 min-h-0 flex-row' : 'flex-1 min-h-0'}
        style={{ gap: space('lg') }}
      >
        <If when={props.tv}>
          <Scroll
            testID="settings-navigation"
            class="min-h-0 shrink-0 rounded-xl bg-muted/50"
            style={{ width: fontScale() >= 1.25 ? 208 : 176 }}
            contentStyle={{ padding: space('xs') }}
          >
            <CardControls
              label="设置分类"
              vertical
              onNavigate={props.store.noteFocusIntent}
              gap={space('xs')}
            >
              <Each
                of={panels.filter(
                  (item) =>
                    (item.id !== 'updates' || !!props.updates) &&
                    (item.id !== 'diagnostics' || diagnosticsAvailable()),
                )}
                key={(item) => item.id}
              >
                {(item) => (
                  <NavigationItem
                    testID={`settings-panel-${item().id}`}
                    label={item().label}
                    icon={item().icon}
                    presentation="rail"
                    target="tv"
                    current={panel() === item().id}

                    class="w-full"
                    onPress={() => panel.set(item().id)}
                  />
                )}
              </Each>
            </CardControls>
          </Scroll>
        </If>
        <View
          testID={readingAbout() ? 'focus-region-settings-about' : undefined}
          focusable={readingAbout()}
          role={readingAbout() ? 'region' : undefined}
          accessibilityLabel={readingAbout() ? '关于内容' : undefined}
          class="flex-1 min-h-0"
        >
          <Scroll
            testID="settings-content"
            class="flex-1 min-h-0"
            contentStyle={{ padding: props.tv ? 6 : 0 }}
          >
            <SettingsPanels.Provider value={true}>
              <View
                style={{ gap: space(props.tv ? 'xl' : 'lg'), maxWidth: props.tv ? undefined : 800 }}
              >
                <If when={!props.tv || panel() === 'appearance'}>
                  <SettingsAppearance store={props.store} />
                </If>
                <If when={!props.tv || panel() === 'playback'}>
                  <SettingsPlayback store={props.store} tv={props.tv} />
                </If>
                <If when={!props.tv || panel() === 'account'}>
                  <SettingsAccount store={props.store} />
                </If>
                <If when={props.updates && (!props.tv || panel() === 'updates')}>
                  {() => (
                    <SettingsUpdates store={props.store} updates={props.updates!} tv={props.tv} />
                  )}
                </If>
                <If when={!props.tv || panel() === 'local-data'}>
                  <SettingsLocalData store={props.store} />
                </If>
                <If when={!props.tv || panel() === 'diagnostics'}>
                  <SettingsDiagnostics store={props.store} />
                </If>
                <If when={props.tv && panel() === 'about'}>
                  <SettingsAbout updates={props.updates} />
                </If>
                {/* Desktop stacks every module on one page, so the version closes it. */}
                <If when={!props.tv}>
                  <SettingsAbout updates={props.updates} />
                </If>
              </View>
            </SettingsPanels.Provider>
          </Scroll>
        </View>
      </View>
    </View>
  );
}
