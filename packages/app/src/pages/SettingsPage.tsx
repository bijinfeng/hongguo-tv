import { Scroll, View, fontScale, signal } from 'nsh';
import { Database, Download, Info, Monitor, Play, ShieldCheck, UserRound } from 'nsh-icon-lucide';
import {
  BackButton,
  CardControls,
  NavigationItem,
  Notice,
  SettingsPanels,
  SettingsSectionHeadings,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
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
import { PageScroll } from '../shell/PageScroll';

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

/** TV keeps a bounded rail and content pane; desktop switches categories with one tab row. */
export function SettingsPage(props: { store: Store; updates?: Updates; tv: boolean }) {
  const panel = signal<SettingsPanel>('appearance');
  const readingAbout = () => props.tv && panel() === 'about';
  const visiblePanels = () =>
    panels.filter(
      (item) =>
        (item.id !== 'updates' || !!props.updates) &&
        (item.id !== 'diagnostics' || diagnosticsAvailable()),
    );
  const header = () => (
    <View style={{ gap: props.tv ? undefined : space('xs') }}>
      <BackButton
        testID="settings-back"
        label={props.store.backLabel()}
        target={props.store.target}
        onPress={props.store.back}
      />
      <If when={!props.tv}>
        <UiText role="page" testID="settings-title">
          设置
        </UiText>
      </If>
    </View>
  );
  const failure = () => (
    <If when={props.store.settings.error() && !props.store.settings.failedKey()}>
      <Notice
        error
        message={props.store.settings.error()}
        retry={props.store.settings.retry}
        testID="settings-save-error"
      />
    </If>
  );
  const content = () => (
    <SettingsPanels.Provider value={true}>
      <View style={{ gap: space(props.tv ? 'xl' : 'lg') }}>
        <If when={panel() === 'appearance'}>
          <SettingsAppearance store={props.store} />
        </If>
        <If when={panel() === 'playback'}>
          <SettingsPlayback store={props.store} tv={props.tv} />
        </If>
        <If when={panel() === 'account'}>
          <SettingsAccount store={props.store} />
        </If>
        <If when={panel() === 'updates' && !!props.updates}>
          <SettingsUpdates store={props.store} updates={props.updates!} tv={props.tv} />
        </If>
        <If when={panel() === 'local-data'}>
          <SettingsLocalData store={props.store} />
        </If>
        <If when={panel() === 'diagnostics'}>
          <SettingsDiagnostics store={props.store} />
        </If>
        <If when={panel() === 'about'}>
          <SettingsAbout updates={props.updates} />
        </If>
      </View>
    </SettingsPanels.Provider>
  );
  if (!props.tv) {
    return (
      <View testID="settings-page" class="flex-1 min-h-0">
        <PageScroll
          target="desktop"
          testID="settings-content"
          top={space('lg')}
          bottom={space('2xl')}
          gap={space('md')}
        >
          {header()}
          {failure()}
          <Tabs
            value={panel()}
            onChange={({ value }) => panel.set(value as SettingsPanel)}
            testID="settings-tabs"
          >
            <View
              class="bg-background w-full border-b border-border"
              style={{ position: 'sticky', top: 0, zIndex: 2 }}
            >
              <TabsList
                variant="line"
                size="md"
                accessibilityLabel="设置分类"
                style={{ gap: space('md'), height: 40 }}
              >
                <Each of={visiblePanels()} key={(item) => item.id}>
                  {(item) => (
                    <TabsTrigger value={item().id} testID={`settings-tab-${item().id}`}>
                      {item().label}
                    </TabsTrigger>
                  )}
                </Each>
              </TabsList>
            </View>
            <Each of={visiblePanels()} key={(item) => item.id}>
              {(item) => (
                <TabsContent value={item().id}>
                  <SettingsSectionHeadings.Provider value={false}>
                    {content()}
                  </SettingsSectionHeadings.Provider>
                </TabsContent>
              )}
            </Each>
          </Tabs>
        </PageScroll>
      </View>
    );
  }
  return (
    <View testID="settings-page" class="flex-1 min-h-0" style={{ gap: space('md') }}>
      {header()}
      {failure()}
      <View class="flex-1 min-h-0 flex-row" style={{ gap: space('lg') }}>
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
            <Each of={visiblePanels()} key={(item) => item.id}>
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
        <View
          testID={readingAbout() ? 'focus-region-settings-about' : undefined}
          focusable={readingAbout()}
          role={readingAbout() ? 'region' : undefined}
          accessibilityLabel={readingAbout() ? '关于内容' : undefined}
          class="flex-1 min-h-0"
        >
          <Scroll testID="settings-content" class="flex-1 min-h-0" contentStyle={{ padding: 6 }}>
            {content()}
          </Scroll>
        </View>
      </View>
    </View>
  );
}
