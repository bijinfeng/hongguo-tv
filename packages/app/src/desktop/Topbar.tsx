import { Logo, space } from '@hongguo/ui';
import { View, type ImageAsset } from 'nsh';
import { SearchForm } from '../SearchForm';

import type { Store } from '../store';

/** Match the side lanes so search stays centered in the usable title bar. */
export function Topbar(props: { store: Store; logoMark: ImageAsset }) {
  return (
    <View class="w-full flex-row items-center" style={{ gap: space('md') }}>
      <View class="flex-1 items-start">
        <Logo mark={props.logoMark} size="compact" />
      </View>
      <View class="min-w-0" style={{ flex: 3, maxWidth: 480 }}>
        <SearchForm store={props.store} />
      </View>
      <View class="flex-1" accessibilityElementsHidden />
    </View>
  );
}
