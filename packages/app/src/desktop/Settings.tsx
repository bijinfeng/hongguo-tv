import { signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Tabs, TabsContent, TabsList, TabsTrigger } from 'nsh-longbridge';
import { BackButton, Notice, SettingsSectionHeadings, space, UiText } from '../../../ui/src/index';
import { SettingsContent } from './settings/content';
import { LoginDialog } from './account/LoginDialog';
import { type SettingsPanel, visibleSettingsPanels } from '../pages/settings/content';
import { PageScroll } from './PageScroll';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** Desktop settings page: page scroll, one tab row and the shared section content. */
export function Settings(props: {
  store: Store;
  updates?: Updates;
  initialPanel?: SettingsPanel;
  openLogin?: boolean;
}) {
  const panel = signal<SettingsPanel>(props.initialPanel ?? 'appearance');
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
            target='desktop'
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
          <Each of={panels()} key={(item) => item.id}>
            {(item) => (
              <TabsContent value={item().id}>
                <SettingsSectionHeadings.Provider value={false}>
                  <SettingsContent
                    store={props.store}
                    updates={props.updates}
                    panel={item().id}
                    openLogin={props.openLogin}
                    loginDialog={LoginDialog}
                  />
                </SettingsSectionHeadings.Provider>
              </TabsContent>
            )}
          </Each>
        </Tabs>
      </PageScroll>
    </View>
  );
}
