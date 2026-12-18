import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-longbridge';
import { Cover, UiText, focusClass, space, tvSpace } from '@hongguo/ui';
import { List, View, effect, fontScale, signal } from 'nsh';
import { RefreshCw } from 'nsh-icon-lucide';
import { FollowNotice } from '../FollowAction';
import { SignedOut, SignedOutLogin } from '../SignedOut';
import { PageFrame } from './PageFrame';
import { businessCover } from '../business-row';
import { dramaTitle } from '../content-labels';
import {
  FollowingEmpty,
  FollowingSkeleton,
  createFollowingPageState,
  followCaption,
  followRowActions,
  type FollowingPageState,
  type FollowingRegister,
} from '../pages/Following';

import type { FollowItem } from '@hongguo/core-client';
import type { Store } from '../store';

const rowFrame = () => ({
  class: 'flex-row items-center rounded-xl bg-surface-subtle',
  style: { gap: tvSpace('heading'), paddingHorizontal: space('md'), paddingVertical: space('sm') },
});

/**
 * TV following composition. The list is its own scroll lane, and a remote lands on the first
 * row's own action rather than on the refresh utility.
 */
export function Following(props: { store: Store }) {
  const page = createFollowingPageState(props);
  const width = signal(0);
  const columns = () => (width() >= 2 * 360 * fontScale() + tvSpace('heading') ? 2 : 1);
  const claimEntry = () => {
    if (!page.active() || !page.signedIn()) return;
    const first = page.items()[0];
    if (!first) return;
    const primary = page.rowRef(`${first.drama ? 'open' : 'cancel'}:${first.series_id}`);
    if (!primary) return;
    props.store.primaryRef('following', primary);
    // The pending entry plan is consumed once, and rows register after mount: telling the store the
    // target is ready here is what actually moves focus onto it.
    props.store.primaryReady('following');
  };
  const register: FollowingRegister = (key, ref, previous) => {
    page.register(key, ref, previous);
    // A row's action can arrive after its data: this is what retries the entry claim for that row.
    if (ref && page.items().length) claimEntry();
  };
  effect(() => {
    if (!page.active()) return;
    if (page.follow.loading() || page.mutationPending()) return;
    if (page.items().length) {
      claimEntry();
      return;
    }
    // A guest page has no rows to land on; its own sign-in action publishes the entry instead.
    const recovery = page.recoveryRef();
    if (!page.signedIn() || !recovery) return;
    props.store.primaryRef('following', recovery);
    props.store.primaryReady('following');
  });
  return (
    <PageFrame testID="following-page">
      <View
        testID="following-toolbar"
        class="flex-row flex-wrap items-center justify-between"
        style={{ gap: tvSpace('control') }}
      >
        <UiText role="page">{t('following.title')}</UiText>
        {/* Refresh exists to re-read the follow list; signed out there is nothing to re-read, and a
            permanently disabled button next to the page's one real action only competes with it. */}
        <If when={page.signedIn()}>
          <Button
            class={focusClass()}
            variant="outline"
            size="lg"
            testID="following-refresh"
            loading={page.follow.loading()}
            disabled={!page.active() || page.mutationPending()}
            ref={(ref) => {
              page.refreshRef(ref);
              props.store.primaryRef('following', ref);
            }}
            onPress={page.refresh}
            accessibilityLabel={t('library.action.refresh')}
          >
            <Icon icon={RefreshCw} />
            {t('library.action.refresh')}
          </Button>
        </If>
      </View>
      <If when={!page.signedIn()}>
        <View class="rounded-xl bg-surface-subtle">
          <SignedOut
            action={
              <SignedOutLogin
                store={props.store}
                subject="following"
                size="lg"
                active={page.active()}
                entryRef={(ref) => props.store.primaryRef('following', ref)}
              />
            }
            testID="following-signed-out"
            subject="following"
            layout="inline"
            benefit={t('following.benefit')}
          />
        </View>
      </If>
      <FollowNotice
        store={props.store}
        active={page.active()}
        testID="following-state"
        showInitialLoading={false}
      />
      <If when={page.signedIn()}>
        <List
          ref={page.list}
          testID="following-list"
          viewport="own"
          each={page.items()}
          numColumns={columns()}
          header={
            page.follow.loading() && !page.follow.snapshot()
              ? () => (
                  <FollowingSkeleton
                    frame={{
                      ...rowFrame(),
                      style: {
                        ...rowFrame().style,
                        width: Math.max(
                          1,
                          (width() - (columns() - 1) * tvSpace('heading')) / columns(),
                        ),
                      },
                    }}
                    cover={businessCover.tvPoster}
                    columns={columns()}
                    gap={tvSpace('heading')}
                  />
                )
              : page.follow.snapshot() && !page.items().length
                ? () => <FollowingEmpty page={page} layout="inline" actionSize="lg" />
                : undefined
          }
          keyExtractor={(item) => item.series_id}
          estimatedItemSize={128 * fontScale()}
          class="flex-1 min-h-0"
          contentStyle={{
            paddingBottom: tvSpace('page'),
            columnGap: tvSpace('heading'),
          }}
          onLayout={({ bounds }) => {
            width.set(bounds.size.width);
            page.onLayout();
          }}
          onScroll={() => {
            if (page.active()) void page.capture();
          }}
        >
          {(item) => (
            <View style={{ paddingBottom: tvSpace('heading') }}>
              <TvFollowRow item={item()} page={page} register={register} />
            </View>
          )}
        </List>
      </If>
    </PageFrame>
  );
}

function TvFollowRow(props: {
  item: FollowItem;
  page: FollowingPageState;
  register: FollowingRegister;
}) {
  const register = followRowActions(props);
  const title = () =>
    props.item.drama ? dramaTitle(props.item.drama.title) : t('library.contentUnavailable');
  return (
    <View
      class={rowFrame().class}
      style={rowFrame().style}
      testID={`following-row-${props.item.series_id}`}
    >
      <If when={props.item.drama}>
        <View
          testID={`following-cover-${props.item.series_id}`}
          class="shrink-0"
          style={businessCover.tvPoster}
        >
          <Cover
            src={props.item.drama?.cover_fallback || props.item.drama?.cover}
            title={title()}
            class="w-full h-full"
          />
        </View>
      </If>
      <View class="flex-1 min-w-0" style={{ gap: space('xs') }}>
        <View style={{ gap: space('xs') }}>
          <UiText role="title" lines={2} testID={`following-title-${props.item.series_id}`}>
            {title()}
          </UiText>
          <If when={followCaption(props.item)}>
            <UiText role="body" tone="muted" lines={3}>
              {followCaption(props.item)}
            </UiText>
          </If>
        </View>
      </View>
      <View class="shrink-0" style={{ gap: tvSpace('content') }}>
        <If when={props.item.drama}>
          <Button
            class={focusClass()}
            variant="ghost"
            testID={`following-open-${props.item.series_id}`}
            onPress={() => void props.page.openDetail(props.item)}
            accessibilityLabel={t('library.action.viewDetailsLabel', { title: title() })}
            ref={(controlNode) => {
              register('open', controlNode);
            }}
          >
            {t('library.action.viewDetails')}
          </Button>
        </If>
        <Button
          class={focusClass()}
          variant="outline"
          testID={`following-cancel-${props.item.series_id}`}
          loading={props.page.pending(props.item.series_id)}
          disabled={props.page.blocked()}
          onPress={() => void props.page.cancel(props.item)}
          accessibilityLabel={t('following.action.unfollowLabel', { title: title() })}
          ref={(controlNode) => {
            register('cancel', controlNode);
          }}
        >
          {t('following.action.unfollow')}
        </Button>
      </View>
    </View>
  );
}
