import { t } from 'nsh/i18n';
import { Button } from 'nsh-longbridge';
import { Logo, space } from '@hongguo/ui';

import { View, signal, type ImageAsset } from 'nsh';
import { TvNavigation } from '../shell/Navigation';

import type { Store } from '../store';

/** Four destinations and two tools; account identity belongs to Mine. */
export function TvHeader(props: { store: Store; logoMark: ImageAsset }) {
  const focused = signal<'search' | 'settings' | undefined>(undefined);
  return (
    <View testID="tv-header" class="flex-row flex-wrap items-center" style={{ gap: space('xl') }}>
      {/* Use the same compact brand lockup as the desktop window bar. */}
      <Logo mark={props.logoMark} size="compact" />
      <View style={{ flexGrow: 1, flexShrink: 0, flexBasis: 'max-content', maxWidth: '100%' }}>
        <TvNavigation store={props.store} />
      </View>
      <View class="flex-row items-center" style={{ gap: space('xs'), marginLeft: 'auto' }}>
        <Button
          variant={focused() === 'search' ? 'default' : 'ghost'}
          size="lg"
          class="focus-visible:outline-0"
          testID="nav-search"
          iconOnly
          onFocus={() => focused.set('search')}
          onBlur={() => {
            if (focused() === 'search') focused.set(undefined);
          }}
          ref={(ref) => props.store.primaryRef('search', ref)}
          onPress={props.store.openSearch}
          accessibilityLabel={t('shell.searchDramas')}
          icon="search"
        />
        <Button
          variant={focused() === 'settings' ? 'default' : 'ghost'}
          size="lg"
          class="focus-visible:outline-0"
          testID="nav-settings"
          iconOnly
          onFocus={() => focused.set('settings')}
          onBlur={() => {
            if (focused() === 'settings') focused.set(undefined);
          }}
          ref={(ref) => props.store.primaryRef('settings', ref)}
          onPress={() => props.store.settingsPage()}
          accessibilityLabel={t('shell.settings')}
          icon="settings"
        />
      </View>
    </View>
  );
}
