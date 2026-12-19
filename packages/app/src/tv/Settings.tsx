import { fontScale, Scroll, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import {
  BackButton,
  CardControls,
  NavigationItem,
  Notice,
  scrollFade,
  space,
  tvSpace,
} from '../../../ui/src/index';
import { SettingsContent } from './settings/content';
import { type SettingsPanel, visibleSettingsPanels } from '../pages/settings/content';

import type { Store } from '../store';
import type { Updates } from '../updates';

/** TV settings page: a bounded category rail beside its own content scroller. */
export function Settings(props: { store: Store; updates?: Updates }) {
  const panel = signal<SettingsPanel>('appearance');
  const readingAbout = () => panel() === 'about';
  const panels = () => visibleSettingsPanels();
  return (
    <View testID='settings-page' class='flex-1 min-h-0' style={{ gap: tvSpace('page') }}>
      <BackButton
        testID='settings-back'
        label={props.store.backLabel()}
        target='tv'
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
                  target='tv'
                  current={panel() === item().id}
                  class='w-full'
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
          accessibilityLabel={readingAbout() ? t('settings.about.region') : undefined}
          class='flex-1 min-h-0'
        >
          <Scroll
            testID='settings-content'
            class='flex-1 min-h-0'
            fadingEdgeLength={scrollFade}
            contentStyle={{ padding: 6 }}
          >
            <SettingsContent store={props.store} updates={props.updates} panel={panel()} />
          </Scroll>
        </View>
      </View>
    </View>
  );
}
