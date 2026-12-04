import { Button, Logo, space } from '@hongguo/ui';

import { View, type ImageAsset } from 'nsh';
import { Navigation } from '../shell/Navigation';

import type { Store } from '../store';

/** Four destinations and two tools; account identity belongs to Mine. */
export function TvHeader(props: { store: Store; logoMark: ImageAsset }) {
  return (
    <View
      testID="tv-header"
      class="flex-row flex-wrap items-center"
      style={{ minHeight: 52, gap: space('lg'), paddingBottom: space('sm') }}
    >
      {/* One lockup size across surfaces: the same brand mark and wordmark in the window bar and
          here. TV keeps the compact size too; at 960×540 points the 24-point mark still reads, and
          the header's height comes from the 40-point navigation controls, not from the logo. */}
      <Logo mark={props.logoMark} size="compact" />
      <View style={{ flexGrow: 1, flexShrink: 0, flexBasis: 'max-content', maxWidth: '100%' }}>
        <Navigation store={props.store} layout="tv" />
      </View>
      <View class="flex-row items-center" style={{ gap: space('xs'), marginLeft: 'auto' }}>
        <Button
          variant="outline"
          testID="nav-search"

          ref={(ref) => props.store.primaryRef('search', ref)}
          onPress={props.store.openSearch}
          accessibilityLabel="搜索短剧"
          icon="search"
        >
          {'搜索'}
        </Button>
        <Button
          variant="outline"
          testID="nav-settings"

          ref={(ref) => props.store.primaryRef('settings', ref)}
          onPress={() => props.store.settingsPage()}
          iconOnly={true}
          accessibilityLabel="设置"
          icon="settings"
        ></Button>
      </View>
    </View>
  );
}
