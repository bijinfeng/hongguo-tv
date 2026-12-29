import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import { Logo, space, tvFocusClass } from '../../../ui/src/tv';

import { cleanup, type ImageAsset, View } from 'nsh';
import { TvNavigation } from './NavigationView';
import { useTvPresentation } from './presentation';

import type { Store } from '../store';

/** Four destinations and two tools; account identity belongs to Mine. */
export function TvHeader(props: { store: Store; logoMark: ImageAsset }) {
  const presentation = useTvPresentation();
  let unregisterSearch: (() => void) | undefined;
  let unregisterSettings: (() => void) | undefined;
  cleanup(() => {
    unregisterSearch?.();
    unregisterSettings?.();
  });
  return (
    <View testID='tv-header' class='flex-row flex-wrap items-center' style={{ gap: space('xl') }}>
      {/* Use the same compact brand lockup as the desktop window bar. */}
      <Logo mark={props.logoMark} size='compact' />
      <View style={{ flexGrow: 1, flexShrink: 0, flexBasis: 'max-content', maxWidth: '100%' }}>
        <TvNavigation store={props.store} />
      </View>
      <View class='flex-row items-center' style={{ gap: space('xs'), marginLeft: 'auto' }}>
        <Button
          variant='ghost'
          size='lg'
          class={tvFocusClass('icon')}
          testID='nav-search'
          iconOnly
          ref={(ref) => {
            unregisterSearch?.();
            unregisterSearch = presentation.primaryRef('search', ref);
          }}
          onPress={props.store.openSearch}
          accessibilityLabel={t('shell.searchDramas')}
          icon='search'
        />
        <Button
          variant='ghost'
          size='lg'
          class={tvFocusClass('icon')}
          testID='nav-settings'
          iconOnly
          ref={(ref) => {
            unregisterSettings?.();
            unregisterSettings = presentation.primaryRef('settings', ref);
          }}
          onPress={() => props.store.settingsPage()}
          accessibilityLabel={t('shell.settings')}
          icon='settings'
        />
      </View>
    </View>
  );
}
