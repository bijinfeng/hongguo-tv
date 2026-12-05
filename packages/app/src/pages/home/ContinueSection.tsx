import { Icon } from 'nsh-icon';
import { Card, CardContent, CardFooter, Skeleton } from '@hongguo/ui';
import { Search } from 'nsh-icon-lucide';
import { View, signal, token, type JSX, type ViewRef } from 'nsh';
import {
  Button,
  CardControls,
  CardRoot,
  ContinueCard,
  Cover,
  focusRingClass,
  Notice,
  MediaProgress,
  space,
  SkeletonRegion,
  UiText,
} from '@hongguo/ui';
import { errorMessage } from '../../error-messages';
import { playbackTime } from '../../format';
import { historyLabel } from '../History';
import { tvColumns } from '../../shell/tv-layout';
import { contentGridWidth } from '../../shell/poster-grid';

import type { Library } from '@hongguo/core-client';
import type { Store } from '../../store';

type Entry = Library['entries'][number];

/** Draft rail keeps three equal columns; a single entry must not stretch across the column. */
const continueTileWidth = () => Math.max(1, Math.floor((contentGridWidth() - space('md') * 2) / 3));

/** Continue card: draft rail card on TV (stacked), horizontal row on desktop. */
function ContinueTile(props: { entry: Entry; store: Store; width?: number }) {
  const entry = () => props.entry;
  const tv = () => props.store.target === 'tv';
  let resumeRef: ViewRef | undefined;
  let detailRef: ViewRef | undefined;
  const resume = () => props.store.watch(entry().drama, () => resumeRef?.focus());
  const openDetail = () => props.store.open(entry().drama, () => detailRef?.focus());
  const duration = () => entry().duration;
  const position = () => entry().position ?? 0;
  // A missing duration stays unknown: no bar claims the entry is at the start.
  const known = () => duration() !== undefined && duration()! > 0;
  const remaining = () => {
    if (!known()) return '';
    const left = duration()! - position();
    return left > 0 ? `· 剩余 ${playbackTime(left)}` : '';
  };
  const coverSource = () => entry().drama.cover_fallback || entry().drama.cover;
  const progress = () => (
    <MediaProgress position={position()} duration={duration()} accessibilityLabel="已看进度" />
  );
  /** The episode is only named when the record has one; unknown is not episode 1. */
  const episodeLabel = () => {
    const episode = entry().episode ?? 0;
    return episode > 0 ? `第 ${episode} 集` : '';
  };
  const subtitle = () => `${episodeLabel()}${remaining()}`;
  const cover = (width: number) => (
    <View class="shrink-0" style={{ width }}>
      <Cover
        src={coverSource()}
        title={entry().drama.title}
        height={width * (4 / 3)}
        variant="compact-poster"
      />
    </View>
  );
  /** The card itself is the press target: cover, title, episode and progress all answer. */
  const card = (width: number, content: () => JSX.Element, extra?: () => JSX.Element) => (
    <CardControls label={entry().drama.title} onNavigate={props.store.noteFocusIntent}>
      <CardRoot
        ref={(ref) => {
          resumeRef = ref;
        }}
        testID={`home-continue-${entry().drama.series_id}`}
        accessibilityLabel={historyLabel(entry())}
        onPress={resume}
        style={{ padding: 0 }}
        class={`flex-1 min-w-0 rounded-(--radius) bg-muted/50 hover:bg-muted active:bg-border ${focusRingClass(4)}`}
      >
        <View class="flex-row items-center" style={{ padding: space('sm'), gap: space('sm') }}>
          {cover(width)}
          {content()}
        </View>
        {extra?.()}
      </CardRoot>
    </CardControls>
  );
  if (tv()) {
    return (
      <View style={{ width: props.width }}>
        <ContinueCard
          density="compact"
          fit="contain"
          testID={`home-continue-${entry().drama.series_id}`}
          title={entry().drama.title}
          image={coverSource()}
          subtitle={subtitle()}
          position={position()}
          duration={duration()}
          label="继续观看"
          accessibilityLabel={historyLabel(entry())}
          onPress={resume}
          onDetail={openDetail}
          buttonRef={(ref) => {
            resumeRef = ref;
          }}
          detailButtonRef={(ref) => {
            detailRef = ref;
          }}
        />
      </View>
    );
  }
  return card(48, () => (
    <View class="flex-1 min-w-0" style={{ gap: space('xs') }}>
      <UiText role="body" weight="strong" lines={1}>
        {entry().drama.title}
      </UiText>
      <UiText role="meta" lines={1}>
        {subtitle()}
      </UiText>
      <If when={known()}>{progress()}</If>
    </View>
  ));
}

function ContinueEmpty(props: { store: Store }) {
  const tv = () => props.store.target === 'tv';
  return (
    <Card>
      <CardContent>
        <View class="flex-row items-center" style={{ gap: space('md') }}>
          <View
            class="shrink-0 items-center justify-center rounded-full bg-accent"
            style={{ width: tv() ? 32 : 44, height: tv() ? 32 : 44 }}
          >
            <Icon icon={Search} class="text-foreground" />
          </View>
          <View class="min-w-0 flex-1" style={{ gap: tv() ? 2 : 4 }}>
            <UiText role="title">还没有观看记录</UiText>
            <UiText role="body" tone="muted" lines={2}>
              挑一部剧，之后可以从这里接着看。
            </UiText>
          </View>
          <Button
            variant="default"
            size={tv() ? 'md' : 'sm'}
            testID="home-continue-discover"
            onPress={() => {
              props.store.navigate('discover');
              props.store.restoreFocus();
            }}
            accessibilityLabel="去找剧"
            icon="search"
          >
            {'去找剧'}
          </Button>
        </View>
      </CardContent>
    </Card>
  );
}

/** Pending rail: the same card, cover and copy rows as a loaded tile, no motion. */
function ContinueSkeleton(props: { store: Store; width: number; count: number }) {
  const tv = () => props.store.target === 'tv';
  const count = () => props.count;
  return (
    <SkeletonRegion
      label="正在加载观看记录"
      testID="home-continue-pending"
      class="flex-row"
      style={{ gap: space('md') }}
    >
      <Each
        of={Array.from({ length: count() }, (_, index) => index)}
        key={(index: number) => index}
      >
        {() =>
          tv() ? (
            <View
              style={{
                width: Math.max(1, (props.width - (count() - 1) * 16) / count()),
              }}
            >
              <Card>
                <CardContent>
                  <View class="flex-row items-center" style={{ gap: space('sm') }}>
                    <Skeleton style={{ width: 56, height: 76 }} />
                    <View class="flex-1" style={{ gap: space('xxs') }}>
                      <Skeleton style={{ width: '72%', height: 18 }} />
                      <Skeleton style={{ width: '46%', height: 12 }} />
                    </View>
                  </View>
                </CardContent>
                <CardFooter>
                  <Skeleton style={{ width: 104, height: token('button-height-sm') }} />
                </CardFooter>
              </Card>
            </View>
          ) : (
            <View style={{ width: continueTileWidth() }}>
              <View
                class="flex-row items-center rounded-(--radius) bg-muted/50"
                style={{ padding: space('sm'), gap: space('sm') }}
              >
                <Skeleton style={{ width: 48, height: 64 }} />
                <View class="flex-1 min-w-0" style={{ gap: space('xs') }}>
                  <View class="justify-center" style={{ height: 24 }}>
                    <Skeleton style={{ width: '64%', height: 14 }} />
                  </View>
                  <View class="justify-center" style={{ height: 21 }}>
                    <Skeleton style={{ width: '42%', height: 12 }} />
                  </View>
                  <Skeleton style={{ width: '100%', height: 2 }} />
                </View>
              </View>
            </View>
          )
        }
      </Each>
    </SkeletonRegion>
  );
}

/** A failed, still-empty library: say what failed and keep the retry in place. */
function ContinueFailure(props: { store: Store }) {
  const library = props.store.library;
  return (
    <Notice
      title="观看记录加载失败"
      message={errorMessage(library.error(), '记录加载失败')}
      error
      retry={() => library.refetch()}
      testID="home-continue-retry"
    />
  );
}

/** “继续观看” rail with the library link, from the home draft. */
export function ContinueSection(props: { store: Store; showAll?: boolean }) {
  const tv = () => props.store.target === 'tv';
  const width = signal(0);
  const count = () => (tv() ? tvColumns('continue', width()) : 3);
  const entries = () => props.store.entries().slice(0, count());
  const library = props.store.library;
  const state = () => library.state();
  const pending = () => state() === 'unresolved' || state() === 'pending';
  return (
    <View
      onLayout={({ bounds }) => {
        if (bounds.size.width > 0) width.set(bounds.size.width);
      }}
    >
      <View
        class="flex-row flex-wrap items-center justify-between"
        style={{ marginBottom: space('md') }}
      >
        <UiText role="section">继续观看</UiText>
        <If when={props.showAll !== false}>
          <Button
            variant="ghost"
            size="sm"
            onPress={() => {
              props.store.openLibrary('history');
              props.store.restoreFocus();
            }}
            accessibilityLabel="全部记录"
            iconEnd="chevron-right"
          >
            {'全部记录'}
          </Button>
        </If>
      </View>
      <If when={entries().length > 0}>
        <View class="flex-row" style={{ gap: space('md') }}>
          <Each of={entries()} key={(entry: Entry) => entry.drama.series_id}>
            {(entry) =>
              tv() ? (
                <ContinueTile
                  entry={entry()}
                  store={props.store}
                  width={tv() ? (width() - (count() - 1) * 16) / count() : undefined}
                />
              ) : (
                <View style={{ width: continueTileWidth() }}>
                  <ContinueTile
                    entry={entry()}
                    store={props.store}
                    width={tv() ? (width() - (count() - 1) * 16) / count() : undefined}
                  />
                </View>
              )
            }
          </Each>
        </View>
      </If>
      <If when={entries().length === 0 && pending()}>
        <ContinueSkeleton store={props.store} width={width()} count={count()} />
      </If>
      <If when={entries().length === 0 && state() === 'errored'}>
        <ContinueFailure store={props.store} />
      </If>
      <If when={entries().length === 0 && !pending() && state() !== 'errored'}>
        <ContinueEmpty store={props.store} />
      </If>
    </View>
  );
}
