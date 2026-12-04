import { Scroll } from 'nsh';
import { ContentColumn } from '../shell/ContentColumn';
import { HomeHero } from '../pages/home/HomeHero';
import { ContinueSection } from '../pages/home/ContinueSection';
import { CatalogSection } from '../pages/home/CatalogSection';

import type { Store } from '../store';

/** TV home composition starts at the hero; the header already names the destination. */
export function Home(props: { store: Store }) {
  return (
    <Scroll testID="home-scroll" class="flex-1 min-h-0" contentStyle={{ flexDirection: 'column' }}>
      <ContentColumn store={props.store}>
        <HomeHero store={props.store} />
        <ContinueSection store={props.store} />
        <CatalogSection store={props.store} />
      </ContentColumn>
    </Scroll>
  );
}
