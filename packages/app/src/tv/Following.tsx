import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import { Button } from 'nsh-longbridge';
import {
  CardControl,
  CardControls,
  ContentArrival,
  Cover,
  UiText,
  focusClass,
  space,
} from '@hongguo/ui';
import { List, View, effect, fontScale } from 'nsh';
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
  class: 'flex-row flex-wrap items-center rounded-xl bg-surface-subtle',
  style: { gap: space('sm'), paddingHorizontal: space('sm'), paddingVertical: space('sm') },
});

/**
 * TV following composition. The list is its own scroll lane, and a remote lands on the first
 * row's own action rather than on the refresh utility.
 */
export function Following(props: { store: Store }) {
  const page = createFollowingPageState(props);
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
    <PageFrame testID="following-page" gap={space('xs')}>
      <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('xs') }}>
        <UiText role="page">{t('following.title')}</UiText>
        {/* Refresh exists to re-read the follow list; signed out there is nothing to re-read, and a
            permanently disabled button next to the page's one real action only competes with it. */}
        <If when={page.signedIn()}>
          <Button
            class={focusClass()}
            variant="outline"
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
                active={page.active()}
                entryRef={(ref) => props.store.primaryRef('following', ref)}
              />
            }
            testID="following-signed-out"
            subject="following"
            benefit={t('following.benefit')}
          />
        </View>
      </If>
      <FollowNotice
        store={props.store}
        active={page.active()}
        testID="following-state"
        showInitialLoading
      />
      <If when={page.signedIn() && page.follow.loading() && !page.follow.snapshot()}>
        <FollowingSkeleton frame={rowFrame()} cover={businessCover.poster} />
      </If>
      <If when={page.signedIn() && page.follow.snapshot() && !page.items().length}>
        <FollowingEmpty page={page} />
      </If>
      <If when={page.signedIn() && page.follow.snapshot()}>
        <ContentArrival class="flex-1">
          <List
            ref={page.list}
            testID="following-list"
            viewport="own"
            each={page.items()}
            keyExtractor={(item) => item.series_id}
            estimatedItemSize={114 * fontScale()}
            class="flex-1"
            contentStyle={{
              paddingVertical: space('xs'),
              paddingHorizontal: space('xs'),
              gap: space('sm'),
            }}
            onLayout={page.onLayout}
            onScroll={() => {
              if (page.active()) void page.capture();
            }}
          >
            {(item) => <TvFollowRow item={item()} page={page} register={register} />}
          </List>
        </ContentArrival>
      </If>
    </PageFrame>
  );
}

/** The remote-sized row: its actions sit under the title, where a remote reaches them in order. */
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
        <View style={businessCover.poster}>
          <Cover
            src={props.item.drama?.cover_fallback || props.item.drama?.cover}
            title={title()}
            class="w-full h-full"
          />
        </View>
      </If>
      <View class="flex-1 min-w-0" style={{ gap: space('xs') }}>
        <View style={{ gap: space('xs') }}>
          <UiText role="content-title">{title()}</UiText>
          <If when={followCaption(props.item)}>
            <UiText role="body" tone="muted">
              {followCaption(props.item)}
            </UiText>
          </If>
        </View>
        <CardControls
          label={t('following.row.actionsLabel', { title: title() })}
          onNavigate={props.page.noteFocusIntent}
          class="flex-wrap"
        >
          <If when={props.item.drama}>
            <CardControl
              enabled={() => true}
              render={(control) => (
                <Button
                  class={focusClass()}
                  variant="outline"
                  testID={`following-open-${props.item.series_id}`}
                  onPress={() => void props.page.openDetail(props.item)}
                  accessibilityLabel={t('library.action.viewDetailsLabel', { title: title() })}
                  ref={(controlNode) => {
                    control.ref(controlNode);
                    register('open', controlNode);
                  }}
                  onFocus={() => {
                    control.onFocus();
                  }}
                  onBlur={() => {
                    control.onBlur();
                  }}
                >
                  {t('library.action.viewDetails')}
                </Button>
              )}
            />
          </If>
          <CardControl
            enabled={() => !props.page.blocked()}
            render={(control) => (
              <Button
                class={focusClass()}
                variant="outline"
                testID={`following-cancel-${props.item.series_id}`}
                loading={props.page.pending(props.item.series_id)}
                disabled={props.page.blocked()}
                onPress={() => void props.page.cancel(props.item)}
                accessibilityLabel={t('following.action.unfollowLabel', { title: title() })}
                ref={(controlNode) => {
                  control.ref(controlNode);
                  register('cancel', controlNode);
                }}
                onFocus={() => {
                  control.onFocus();
                }}
                onBlur={() => {
                  control.onBlur();
                }}
              >
                {t('following.action.unfollow')}
              </Button>
            )}
          />
        </CardControls>
      </View>
    </View>
  );
}
