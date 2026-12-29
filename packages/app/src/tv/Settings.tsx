import { fontScale, Scroll, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import {
  BackButton,
  CardControls,
  NavigationItem,
  Notice,
  scrollFade,
  SettingsPanels,
  space,
  tvSpace,
} from '../../../ui/src/tv';
import { type SettingsPanel, visibleSettingsPanels } from '../pages/settings/content';
import { SettingsAbout } from './settings/about';
import { SettingsAccount } from './settings/Account';
import { SettingsAppearance } from './settings/appearance';
import { SettingsDiagnostics } from './settings/diagnostics';
import { SettingsLocalData } from './settings/local-data';
import { SettingsPlayback } from './settings/playback';
import { SettingsProviders } from './settings/providers';
import { SettingsUpdates, TvUpdateEntry, updateVersionText } from './settings/updates';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** TV owns its category rail, remote focus regions, panel tree and content scroller. */
export function Settings(props: {
  store: Store;
  updates?: Updates;
  initialPanel?: SettingsPanel;
  openLogin?: boolean;
  /** The owning route instance's guard; omitted only by isolated fixtures. */
  active?: () => boolean;
}) {
  const panel = signal<SettingsPanel>(props.initialPanel ?? 'appearance');
  const routeActive = () => props.active?.() !== false;
  const panels = () => visibleSettingsPanels();
  return (
    <View testID='settings-page' class='flex-1 min-h-0' style={{ gap: tvSpace('page') }}>
      <BackButton
        testID='settings-back'
        label={props.store.backLabel()}
        onPress={props.store.back}
      />
      <If when={props.store.settings.error() && !props.store.settings.failedKey()}>
        <Notice
          error
          message={props.store.settings.error()}
          retry={props.store.settings.retry}
          testID='settings-save-error'
        />
      </If>
      <View class='flex-1 min-h-0 flex-row' style={{ gap: space('lg') }}>
        <Scroll
          testID='settings-navigation'
          class='min-h-0 shrink-0 rounded-xl bg-surface-subtle'
          style={{ width: fontScale() >= 1.25 ? 208 : 176 }}
          contentStyle={{ padding: space('xs') }}
        >
          <CardControls
            label={t('settings.categories')}
            vertical
            onNavigate={props.store.noteFocusIntent}
            gap={space('xs')}
          >
            <Each of={panels()} key={(item) => item.id}>
              {(item) => (
                <NavigationItem
                  testID={`settings-panel-${item().id}`}
                  label={t(item().labelKey)}
                  icon={item().icon}
                  presentation='rail'
                  current={panel() === item().id}
                  class='w-full'
                  onPress={() => panel.set(item().id)}
                />
              )}
            </Each>
          </CardControls>
        </Scroll>
        <View class='flex-1 min-h-0'>
          <Scroll
            testID='settings-content'
            class='flex-1 min-h-0'
            fadingEdgeLength={scrollFade}
            contentStyle={{ padding: 6 }}
          >
            <SettingsPanels.Provider value={true}>
              <View style={{ gap: space('xl') }}>
                <If when={panel() === 'appearance'}>
                  <SettingsAppearance store={props.store} />
                </If>
                <If when={panel() === 'playback'}>
                  <SettingsPlayback store={props.store} />
                </If>
                <If when={panel() === 'providers'}>
                  <SettingsProviders
                    store={props.store}
                    active={() => routeActive() && panel() === 'providers'}
                  />
                </If>
                <If when={panel() === 'account'}>
                  <SettingsAccount
                    store={props.store}
                    updates={props.updates}
                    openLogin={props.openLogin}
                    active={() => routeActive() && panel() === 'account'}
                  />
                </If>
                <If when={panel() === 'local-data'}>
                  <SettingsLocalData
                    store={props.store}
                    active={() => routeActive() && panel() === 'local-data'}
                  />
                </If>
                <If when={panel() === 'diagnostics'}>
                  <SettingsDiagnostics store={props.store} />
                </If>
                <If when={panel() === 'about'}>
                  <SettingsAbout
                    updates={props.updates}
                    versionText={props.updates ? updateVersionText(props.updates) : undefined}
                    updateAction={props.updates ? <TvUpdateEntry store={props.store} /> : undefined}
                    updateSettings={props.updates
                      ? <SettingsUpdates store={props.store} />
                      : undefined}
                  />
                </If>
              </View>
            </SettingsPanels.Provider>
          </Scroll>
        </View>
      </View>
    </View>
  );
}
