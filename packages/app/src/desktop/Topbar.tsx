import { Logo, space } from '../../../ui/src/index';
import { type ImageAsset, View } from 'nsh';
import { SearchForm } from '../SearchForm';
import { desktopSidebarWidth } from '../shell/ContentColumn';
import { titleBarContentInset } from './TitleBar';

import type { Store } from '../store';

/**
 * The title bar reads as the rail and the page below it, not as one equal-width toolbar. The brand
 * keeps the rail's axis, and the search stays centered over the page content after both window
 * control insets are removed. Centering over the whole window put the field visibly left of the
 * page because the rail only occupies the window's leading edge.
 */
export function Topbar(props: { store: Store; logoMark: ImageAsset }) {
  const brandLaneWidth = () =>
    Math.max(
      0,
      desktopSidebarWidth() - titleBarContentInset('left') + titleBarContentInset('right'),
    );
  return (
    <View class='w-full flex-row items-center'>
      <View
        testID='topbar-brand'
        class='items-start'
        style={{ width: brandLaneWidth(), flexShrink: 0, paddingLeft: space('xxs') }}
      >
        <Logo mark={props.logoMark} size='compact' testID='topbar-logo-mark' />
      </View>
      <View class='flex-1 min-w-0 flex-row justify-center'>
        <View class='w-full' style={{ maxWidth: 480 }}>
          <SearchForm store={props.store} />
        </View>
      </View>
    </View>
  );
}
