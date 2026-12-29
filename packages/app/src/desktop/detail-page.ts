import { signal } from 'nsh';
import { createDetailPageState, type DetailPageProps } from '../pages/detail/state';

/** The episode range is an interaction choice of this target, not a committed season choice. */
export function createDetailPage(props: DetailPageProps) {
  const page = createDetailPageState(props);
  const chosenSegment = signal<{ key: string; value: number } | undefined>(undefined);
  const pageSize = 24;
  const segment = () => {
    const chosen = chosenSegment();
    return chosen?.key === page.segmentKey() ? chosen.value : page.savedSegment(pageSize);
  };
  return {
    ...page,
    pageSize,
    segment,
    play(episode: Parameters<typeof page.play>[0], source?: () => void) {
      if (!page.active()) return;
      props.store.noteFocusIntent();
      page.play(episode, source);
    },
    setSegment(value: number) {
      if (!page.active()) return;
      chosenSegment.set({ key: page.segmentKey(), value });
    },
    onSeasonChange() {
      if (!page.active()) return;
      props.store.noteFocusIntent();
      chosenSegment.set(undefined);
    },
  };
}

export type DetailPageState = ReturnType<typeof createDetailPage>;
export type { DetailPageProps } from '../pages/detail/state';
