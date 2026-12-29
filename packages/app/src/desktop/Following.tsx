import { t } from 'nsh/i18n';
import { Icon } from 'nsh-icon';
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Skeleton,
} from 'nsh-ui';
import {
  CardControl,
  CardControls,
  ContentArrival,
  Cover,
  radius,
  SkeletonRegion,
  space,
  UiText,
} from '../../../ui/src/desktop';
import { List, View, type ViewProps } from 'nsh';
import { Bell, ChevronRight, RefreshCw } from 'nsh-icon-lucide';
import { FollowNotice } from './FollowAction';
import { SignedOut } from '../SignedOut';
import { PageScroll } from './PageScroll';
import { businessCover } from '../business-row';
import { dramaTitle } from '../content-labels';
import { followCaption } from '../pages/following/model';
import {
  createFollowingPageState,
  type FollowingPageState,
  type FollowingRegister,
  followRowActions,
} from './following-state';

import type { FollowItem } from '../../../core-client/src/index';
import type { Store } from '../store';

const rowFrame = () => ({
  class: 'flex-row items-center rounded-xl bg-surface-subtle',
  style: { gap: space('md'), paddingHorizontal: space('md'), paddingVertical: space('sm') },
});

function FollowingSkeleton(props: {
  frame: { class?: string; style?: ViewProps['style'] };
  cover: ViewProps['style'];
  paddingVertical?: number;
}) {
  return (
    <SkeletonRegion
      label={t('following.loading')}
      testID='following-pending'
      class='flex-col'
      style={{ gap: space('sm'), paddingVertical: props.paddingVertical }}
    >
      <Each of={[0, 1, 2]}>
        {() => (
          <View class={props.frame.class} style={props.frame.style} accessibilityElementsHidden>
            <Skeleton style={props.cover} />
            <View class='flex-1' style={{ gap: space('xs') }}>
              <Skeleton style={{ width: '40%', height: 16 }} />
              <Skeleton style={{ width: '26%', height: 12 }} />
            </View>
          </View>
        )}
      </Each>
    </SkeletonRegion>
  );
}

function FollowingEmpty(props: { page: FollowingPageState }) {
  return (
    <View class='rounded-xl bg-surface-subtle'>
      <Empty testID='following-empty'>
        <EmptyHeader>
          <EmptyMedia variant='icon'>
            <Icon icon={Bell} />
          </EmptyMedia>
          <EmptyTitle>
            {t(props.page.follow.stale() ? 'following.empty.stale' : 'following.empty.none')}
          </EmptyTitle>
          <EmptyDescription>{t('following.benefit')}</EmptyDescription>
        </EmptyHeader>
        <View class='items-start'>
          <Button
            variant='outline'
            testID='following-empty-discover'
            ref={props.page.emptyRef}
            onPress={props.page.discover}
            accessibilityLabel={t('library.action.browse')}
          >
            {t('library.action.browse')}
          </Button>
        </View>
      </Empty>
    </View>
  );
}

/**
 * Desktop following composition: the page scrolls, so the heading and the rows travel together.
 */
export function Following(props: { store: Store }) {
  const page = createFollowingPageState(props);
  return (
    <PageScroll testID='following-page' top={24} gap={space('md')} onScrollSettled={page.capture}>
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('md') }}>
        <UiText role='page'>{t('following.title')}</UiText>
        {/* Refresh exists to re-read the follow list; signed out there is nothing to re-read, and a
            permanently disabled button next to the page's one real action only competes with it. */}
        <If when={page.signedIn()}>
          <Button
            variant='outline'
            testID='following-refresh'
            loading={page.follow.loading()}
            disabled={!page.active() || page.mutationPending()}
            ref={page.refreshRef}
            onPress={page.refresh}
            accessibilityLabel={t('library.action.refresh')}
          >
            <Icon icon={RefreshCw} />
            {t('library.action.refresh')}
          </Button>
        </If>
      </View>
      <If when={!page.signedIn()}>
        <View class='rounded-xl bg-surface-subtle'>
          <SignedOut
            testID='following-signed-out'
            subject='following'
            benefit={t('following.benefit')}
          />
        </View>
      </If>
      <FollowNotice
        store={props.store}
        active={page.active()}
        testID='following-state'
        showInitialLoading={false}
      />
      <If when={page.signedIn() && page.follow.loading() && !page.follow.snapshot()}>
        <FollowingSkeleton
          frame={rowFrame()}
          cover={{ ...businessCover.card, borderRadius: radius('xl') }}
          paddingVertical={space('xs')}
        />
      </If>
      <If when={page.signedIn() && page.follow.snapshot() && !page.items().length}>
        <FollowingEmpty page={page} />
      </If>
      <If when={page.signedIn() && page.follow.snapshot()}>
        <ContentArrival class='flex-1'>
          <List
            ref={page.list}
            testID='following-list'
            viewport='parent'
            each={page.items()}
            keyExtractor={(item) => item.series_id}
            estimatedItemSize={businessCover.card.height + 2 * space('sm')}
            class='w-full'
            contentStyle={{
              paddingVertical: space('xs'),
              paddingHorizontal: undefined,
              gap: space('sm'),
            }}
            onLayout={page.onLayout}
          >
            {(item) => <DesktopFollowRow item={item()} page={page} register={page.register} />}
          </List>
        </ContentArrival>
      </If>
    </PageScroll>
  );
}

/** The pointer row: one compact line, with the detail link and its cancel beside the title. */
function DesktopFollowRow(props: {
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
      <View style={businessCover.card}>
        <Cover
          src={props.item.drama?.cover_fallback || props.item.drama?.cover}
          title={title()}
          class='w-full h-full'
          compactPlaceholder
        />
      </View>
      <View class='flex-1 min-w-0 flex-row flex-wrap items-center' style={{ gap: space('xs') }}>
        <View class='min-w-0 grow shrink basis-48' style={{ gap: space('xxs') }}>
          <UiText role='content-title'>{title()}</UiText>
          <If when={followCaption(props.item)}>
            <UiText role='meta' tone='muted'>
              {followCaption(props.item)}
            </UiText>
          </If>
        </View>
        <CardControls
          label={t('following.row.actionsLabel', { title: title() })}
          onNavigate={props.page.noteFocusIntent}
          class='flex-wrap max-w-full'
        >
          <If when={props.item.drama}>
            <CardControl
              enabled={() => true}
              render={(control) => (
                <Button
                  variant='ghost'
                  size='sm'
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
                  <Icon icon={ChevronRight} />
                </Button>
              )}
            />
          </If>
          <CardControl
            enabled={() => !props.page.blocked()}
            render={(control) => (
              <Button
                variant='outline'
                size='sm'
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
