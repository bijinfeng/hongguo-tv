import { Scroll } from 'nsh';
import { UiText } from '@hongguo/ui';
import { ContentColumn } from '../shell/ContentColumn';
import { HomeHero } from '../pages/home/HomeHero';
import { ContinueSection } from '../pages/home/ContinueSection';
import { CatalogSection } from '../pages/home/CatalogSection';

import type { Store } from '../store';

/** Desktop home composition owns the page heading and window-sized content column. */
export function Home(props: { store: Store }) {
  return (
    <Scroll testID="home-scroll" class="flex-1 min-h-0" contentStyle={{ flexDirection: 'column' }}>
      <ContentColumn store={props.store}>
        <UiText role="page">把今晚，留给好故事。</UiText>
        <HomeHero store={props.store} />
        <ContinueSection store={props.store} />
        <CatalogSection store={props.store} />
      </ContentColumn>
    </Scroll>
  );
}
