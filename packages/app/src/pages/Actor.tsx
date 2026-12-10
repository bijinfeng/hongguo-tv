import { View, resource, signal, effect, lifecycle, type ViewRef } from 'nsh';
import {
  Avatar,
  BackButton,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  ExpandableText,
  Notice,
  UiText,
  space,
} from '@hongguo/ui';
import { Icon } from 'nsh-icon';
import { Clapperboard } from 'nsh-icon-lucide';
import { captureRequest, type ActorWorksResult } from '@hongguo/core-client';
import { PosterGridSkeleton } from '../shell/PosterGridSkeleton';
import { POSTER_PAGE_ROW_GAP, PosterPage } from './PosterPage';

import type { Store } from '../store';

export function Actor(props: { store: Store; actorId: string; title: string; active: boolean }) {
  const desktop = props.store.target === 'desktop';
  const request = captureRequest();
  const snapshot = signal<ActorWorksResult | undefined>(undefined);
  const selected = signal('');
  let back: ViewRef | undefined;
  const result = resource(
    () => (props.active && lifecycle() === 'active' && !snapshot() ? props.actorId : undefined),
    (id, { signal }) =>
      request<ActorWorksResult>(`/api/v1/actors/works?actor_id=${encodeURIComponent(id)}`, signal),
  );
  effect(() => {
    const data = result();
    if (data) snapshot.set(data);
  });
  const data = () => snapshot() ?? result();
  const name = () => data()?.actor.name || props.title;
  const loading = () => result.loading() && !data();
  const empty = () => data()?.items.length === 0;
  const header = () => (
    <View style={{ gap: space('sm') }}>
      <BackButton
        buttonRef={(ref) => {
          back = ref;
        }}
        testID="actor-back"
        label={props.store.backLabel()}
        target={props.store.target}
        onPress={() => props.store.back()}
      />
      <View
        testID="actor-profile"
        class={desktop ? 'flex-row items-start' : 'flex-row items-start rounded-xl bg-muted/50'}
        style={{ gap: space('md'), padding: desktop ? undefined : space('md') }}
      >
        <View class="shrink-0" style={{ paddingTop: space('xxs') }}>
          <Avatar src={data()?.actor.avatar} name={name()} size="lg" accessibilityLabel="" />
        </View>
        <View
          class="flex-1 min-w-0 gap-2"
          style={desktop ? { gap: space('xs'), maxWidth: 720 } : undefined}
        >
          <UiText role="page" lines={2} testID="actor-name">
            {name()}
          </UiText>
          <If when={data()?.actor.description}>
            {(description) => (
              <ExpandableText
                testID="actor-bio"
                text={description()}
                tone="muted"
                collapsedLines={3}
              />
            )}
          </If>
        </View>
      </View>
      <View style={{ marginTop: desktop ? space('md') : undefined }}>
        <UiText role="section" testID="actor-works-title">
          作品
        </UiText>
      </View>
      <If when={loading()}>
        <If when={desktop} else={<Notice testID="actor-loading" message="正在加载作品…" />}>
          <PosterGridSkeleton
            testID="actor-loading"
            label="正在加载作品"
            rowGap={POSTER_PAGE_ROW_GAP}
          />
        </If>
      </If>
      <If when={result.error() && (!desktop || !loading())}>
        <Notice testID="actor-load-error" error message="作品未能加载" retry={result.refetch} />
      </If>
      <If when={empty()}>
        <View class="bg-muted/50 rounded-xl">
          <Empty testID="actor-empty">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icon icon={Clapperboard} />
              </EmptyMedia>
              <EmptyTitle>{desktop ? '暂无作品' : '这位演员还没有可播放的作品'}</EmptyTitle>
              <If when={!desktop}>
                <EmptyDescription>作品上线后会出现在这里。</EmptyDescription>
              </If>
            </EmptyHeader>
          </Empty>
        </View>
      </If>
    </View>
  );
  return (
    <PosterPage
      target={props.store.target}
      onEmptyFocus={() => back?.focus()}
      active={props.active}
      testID="actor-results"
      pageTestID="actor-works"
      collection={props.actorId}
      label="演员作品"
      items={data()?.items ?? []}
      selected={selected()}
      onNavigate={props.store.noteFocusIntent}
      focusGuard={props.store.focusGuard}
      frame={{ top: space('md'), gap: space('sm') }}
      tvFrame={{ top: space('xxs'), gap: space('md') }}
      caption={(drama) => (drama.episode_count ? `${drama.episode_count} 集` : undefined)}
      onOpen={(drama, restore) => {
        selected.set(drama.series_id);
        props.store.open(drama, restore);
      }}
      header={header}
    />
  );
}
