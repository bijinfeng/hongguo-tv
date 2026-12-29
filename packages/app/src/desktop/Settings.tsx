import { signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'nsh-ui';
import {
  BackButton,
  Notice,
  SettingsPanels,
  SettingsSectionHeadings,
  space,
  UiText,
} from '../../../ui/src/desktop';
import { type SettingsPanel, visibleSettingsPanels } from '../pages/settings/content';
import { UpdateInlineActions } from './UpdateInline';
import { PageScroll } from './PageScroll';
import { SettingsAbout } from './settings/about';
import { SettingsAccount } from './settings/Account';
import { SettingsAppearance } from './settings/appearance';
import { SettingsDiagnostics } from './settings/diagnostics';
import { SettingsLocalData } from './settings/local-data';
import { SettingsPlayback } from './settings/playback';
import { SettingsProviders } from './settings/providers';
import { SettingsUpdates } from './settings/updates';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** Desktop owns the settings tabs, page scroll and the concrete panels they present. */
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
    <View testID='settings-page' class='flex-1 min-h-0'>
      <PageScroll
        testID='settings-content'
        top={space('lg')}
        bottom={space('2xl')}
        gap={space('md')}
      >
        <View style={{ gap: space('xs') }}>
          <BackButton
            testID='settings-back'
            label={props.store.backLabel()}
            onPress={props.store.back}
          />
          <UiText role='page' testID='settings-title'>
            {t('settings.title')}
          </UiText>
        </View>
        <If when={props.store.settings.error() && !props.store.settings.failedKey()}>
          <Notice
            error
            message={props.store.settings.error()}
            retry={props.store.settings.retry}
            testID='settings-save-error'
          />
        </If>
        <SettingsPanels.Provider value={true}>
          <SettingsSectionHeadings.Provider value={false}>
            <Tabs
              value={panel()}
              onChange={({ value }) => panel.set(value as SettingsPanel)}
              testID='settings-tabs'
            >
              <View
                class='bg-background w-full border-b border-border'
                style={{ position: 'sticky', top: 0, zIndex: 2 }}
              >
                <TabsList
                  variant='line'
                  size='md'
                  accessibilityLabel={t('settings.categories')}
                  style={{ gap: space('md'), height: 40 }}
                >
                  <Each of={panels()} key={(item) => item.id}>
                    {(item) => (
                      <TabsTrigger value={item().id} testID={`settings-tab-${item().id}`}>
                        {t(item().labelKey)}
                      </TabsTrigger>
                    )}
                  </Each>
                </TabsList>
              </View>
              <TabsContent value='appearance'>
                <SettingsAppearance store={props.store} />
              </TabsContent>
              <TabsContent value='playback'>
                <SettingsPlayback
                  store={props.store}
                  active={() => routeActive() && panel() === 'playback'}
                />
              </TabsContent>
              <TabsContent value='providers'>
                <SettingsProviders
                  store={props.store}
                  active={() => routeActive() && panel() === 'providers'}
                />
              </TabsContent>
              <TabsContent value='account'>
                <SettingsAccount
                  store={props.store}
                  updates={props.updates}
                  openLogin={props.openLogin}
                  active={() => routeActive() && panel() === 'account'}
                />
              </TabsContent>
              <TabsContent value='local-data'>
                <SettingsLocalData
                  store={props.store}
                  active={() => routeActive() && panel() === 'local-data'}
                />
              </TabsContent>
              <TabsContent value='diagnostics'>
                <If when={panels().some((item) => item.id === 'diagnostics')}>
                  <SettingsDiagnostics store={props.store} />
                </If>
              </TabsContent>
              <TabsContent value='about'>
                <SettingsAbout
                  updates={props.updates}
                  updateAction={props.updates
                    ? (
                      <UpdateInlineActions
                        updates={props.updates}
                        focusGuard={props.store.focusGuard}
                      />
                    )
                    : undefined}
                  updateSettings={props.updates
                    ? <SettingsUpdates store={props.store} updates={props.updates} />
                    : undefined}
                />
              </TabsContent>
            </Tabs>
          </SettingsSectionHeadings.Provider>
        </SettingsPanels.Provider>
      </PageScroll>
    </View>
  );
}
