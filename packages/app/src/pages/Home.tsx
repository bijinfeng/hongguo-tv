import { Scroll } from 'nsh';
import { UiText } from '@hongguo/ui';
import type { Store } from '../store';
import { ContentColumn } from '../shell/ContentColumn';
import { HomeHero } from './home/HomeHero';
import { ContinueSection } from './home/ContinueSection';
import { CatalogSection } from './home/CatalogSection';

/** Home: draft greeting, hero, continue rail and the catalog grid inside the shared column. */
export function Home(props: { store: Store }) {
  const tv = () => props.store.target === 'tv';
  return (
    <Scroll testID="home-scroll" class="flex-1 min-h-0" contentStyle={{ flexDirection: 'column' }}>
      <ContentColumn store={props.store}>
        {/* Each draft names home's own h1 instead of repeating the current tab: the greeting
            carries it on desktop (`.page-heading h1`), and the TV draft starts at the hero,
            whose featured title takes the level there. */}
        <If when={!tv()}>
          <UiText role="page">把今晚，留给好故事。</UiText>
        </If>
        <HomeHero store={props.store} />
        {/* Featured, then what the viewer came back to finish, then the poster row. TV had the
            catalogue first, so the episode most likely to be resumed sat below a full shelf; the
            draft's order (docs/design/tv-redesign.md#页面与状态) puts 紧凑续播 before the row, and
            desktop already read that way. Both targets now share one order. */}
        <ContinueSection store={props.store} />
        <CatalogSection store={props.store} />
      </ContentColumn>
    </Scroll>
  );
}
