import type { Drama } from '@hongguo/core-client';
import type { SourceRestore } from '../../shared/page-contract';
import type { Store } from '../../store';

/**
 * The hero's copy and actions, read from the one home catalog and the one library. The desktop
 * and TV pages draw their own card and skeleton; neither keeps a second featured selection.
 */
export function createHomeHero(store: Pick<Store, 'homeCatalog' | 'resume' | 'watch' | 'open'>) {
  const catalog = store.homeCatalog;
  const featured = () => catalog.data()?.items?.[0];
  /** No data yet and no failure: the only state that owns a hero skeleton. */
  const unresolved = () => catalog.data() === undefined && !catalog.error();
  const resume = () => {
    const drama = featured();
    return drama ? store.resume(drama) : undefined;
  };
  return {
    featured,
    unresolved,
    meta: () => {
      const drama = featured();
      if (!drama) return '红果精选';
      const kind = drama.tags?.slice(0, 2).join(' · ');
      const count = drama.episode_count ? `全 ${drama.episode_count} 集` : '';
      return [kind, count].filter(Boolean).join(' · ');
    },
    watchLabel: () => {
      const entry = resume();
      return entry?.episode ? `继续第 ${entry.episode} 集` : '立即观看';
    },
    cover: (drama: Drama) => drama.cover_fallback || drama.cover,
    watch: (drama: Drama, restore: SourceRestore) => store.watch(drama, restore),
    open: (drama: Drama, restore: SourceRestore) => store.open(drama, restore),
  };
}

export type HomeHero = ReturnType<typeof createHomeHero>;
