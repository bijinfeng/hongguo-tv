import { Scroll, signal, View } from 'nsh';
import { Button } from 'nsh-ui';
import { UiText } from '../../ui/src/index';
import { SeasonPicker as DesktopSeasonPicker } from '../src/desktop/SeasonPicker';
import { SeasonPicker as TvSeasonPicker } from '../src/tv/SeasonPicker';
import { SeasonPicker as MobileSeasonPicker } from '../src/mobile/SeasonPicker';
import { createSeasons } from '../src/seasons';

import type { Drama, SeriesSeason } from '../../core-client/src/index';

const drama = (id: string, title = `作品${id}`): Drama => ({
  series_id: id,
  title,
  cover: '',
  intro: '',
  episode_count: 2,
});
const rows: SeriesSeason[] = [
  {
    drama: drama('200'),
    label: ' 官方第二季 ',
    playable: true,
    upcoming: false,
    first_video_id: '2001',
  },
  { drama: drama('300', '未编号的新故事'), label: ' ', playable: false, upcoming: true },
  { drama: drama('400'), playable: false, upcoming: false },
];

function PickerFacts(props: { target: 'desktop' | 'tv' | 'mobile' }) {
  const SeasonPicker = props.target === 'tv'
    ? TvSeasonPicker
    : props.target === 'mobile'
    ? MobileSeasonPicker
    : DesktopSeasonPicker;
  const active = signal(true);
  const changes = signal<string[]>([]);
  const reads = signal(0);
  const failure = signal(false);
  const source = signal(drama('100', '原始作品'));
  const playingId = signal<string | undefined>();
  const saved = signal<{ video_id?: string; completed?: boolean } | undefined>();
  const seasons = createSeasons(
    async <T,>(path: string, _abort?: AbortSignal, body?: unknown) => {
      if (body !== undefined || !path.startsWith('/api/v1/series/seasons?series_id=')) {
        throw new Error('Unexpected side effect');
      }
      reads.set(reads() + 1);
      if (failure()) throw new Error('Synthetic catalog failure');
      return { items: rows } as T;
    },
    source,
    active,
  );
  return (
    <View class='flex-1 gap-4'>
      <View class='flex-row flex-wrap gap-3'>
        <Button
          variant='outline'
          testID='picker-inactive'
          onPress={() => active.set(false)}
          accessibilityLabel='停用选择'
        >
          {'停用选择'}
        </Button>
        <Button
          variant='outline'
          testID='picker-active'
          onPress={() => active.set(true)}
          accessibilityLabel='启用选择'
        >
          {'启用选择'}
        </Button>
        <Button
          variant='outline'
          testID='picker-fail'
          onPress={() => {
            failure.set(true);
            source.set(drama('900'));
          }}
          accessibilityLabel='失败新来源'
        >
          {'失败新来源'}
        </Button>
        <Button
          variant='outline'
          testID='picker-recover'
          onPress={() => failure.set(false)}
          accessibilityLabel='恢复服务'
        >
          {'恢复服务'}
        </Button>
        <Button
          variant='outline'
          testID='picker-playing-source'
          onPress={() => playingId.set('100')}
          accessibilityLabel='原季正在播放'
        >
          {'原季正在播放'}
        </Button>
        <Button
          variant='outline'
          testID='picker-playing-second'
          onPress={() => playingId.set('200')}
          accessibilityLabel='第二季正在播放'
        >
          {'第二季正在播放'}
        </Button>
        <Button
          variant='outline'
          testID='picker-playing-none'
          onPress={() => playingId.set(undefined)}
          accessibilityLabel='清除播放状态'
        >
          {'清除播放状态'}
        </Button>
        <Button
          variant='outline'
          testID='picker-resumable'
          onPress={() => saved.set({ video_id: '2001', completed: false })}
          accessibilityLabel='第二季未看完'
        >
          {'第二季未看完'}
        </Button>
        <Button
          variant='outline'
          testID='picker-completed'
          onPress={() => saved.set({ video_id: '2001', completed: true })}
          accessibilityLabel='第二季已看完'
        >
          {'第二季已看完'}
        </Button>
        <Button
          variant='outline'
          testID='picker-no-video'
          onPress={() => saved.set({ completed: false })}
          accessibilityLabel='第二季无有效进度'
        >
          {'第二季无有效进度'}
        </Button>
      </View>
      <UiText>
        {`picker:selected:${seasons.selectedId()} · availability:${seasons.availability()}`}
      </UiText>
      <UiText>{`picker:changes:${changes().join(',') || 'none'} · reads:${reads()}`}</UiText>
      <UiText>{`picker:playing:${playingId() ?? 'none'}`}</UiText>
      <UiText>
        {`picker:order:${
          seasons
            .items()
            .map((row) => row.drama.series_id)
            .join(',')
        }`}
      </UiText>
      <Scroll class='flex-1'>
        <View class='py-2'>
          <SeasonPicker
            seasons={seasons}
            playingIdentity={playingId() ? `hongguo:${playingId()}` : undefined}
            resume={(drama) => (drama.series_id === '200' ? saved() : undefined)}
            onChange={(id) => changes.update((all) => [...all, id])}
          />
        </View>
      </Scroll>
    </View>
  );
}

/** Real-controller preview composed only from the UI package's public controls. */
export function SeasonComponents(props: { target?: 'desktop' | 'tv' | 'mobile' } = {}) {
  return (
    <>
      <View class='flex-1 bg-background p-8 gap-4'>
        <PickerFacts target={props.target ?? 'desktop'} />
      </View>
    </>
  );
}
