import { cleanup, fontScale, type JSX, View, type ViewRef } from 'nsh';
import { t } from 'nsh/i18n';
import { Button } from 'nsh-ui';
import { ContentArrival, Notice, space, tvFocusClass, tvSpace, UiText } from '../../../ui/src/tv';
import type { Drama } from '../../../core-client/src/index';
import type { RankingsController } from '../rankings';
import { rankingTitle } from '../pages/rankings/model';
import { browsePagination } from './browse-pagination';
import { BrowsePaginationTail } from './LoadMore';
import { RankingsList, RankingsPending } from './RankingsList';
import { RankingsToolbar, RankingsToolbarSkeleton } from './RankingsToolbar';

export type RankingsContentProps = {
  rankings: RankingsController;
  active: boolean;
  onOpen: (drama: Drama, restore: () => void) => void;
  onActor: (id: string, title: string, restore: () => void, providerId: string) => void;
  onSource: (restore: () => void) => void;
  onNavigate: () => void;
  focusGuard: () => () => boolean;
  onPrimary: (ref: ViewRef) => void;
  sourceFilter?: JSX.Element;
};

/** TV owns the independent filter rail, option panels and remote result lane. */
export function RankingsContent(props: RankingsContentProps) {
  const unknown = () => !props.rankings.data() && !props.rankings.error();
  const paging = browsePagination(props.rankings, () => props.active);
  let primary: ViewRef | undefined;
  let disposed = false;
  cleanup(() => {
    disposed = true;
  });
  const primaryRef = (ref: ViewRef) => {
    primary = ref;
    props.onPrimary(ref);
  };
  const switchBoard = () => {
    props.onNavigate();
    if (props.active && !disposed) primary?.focus();
  };
  return (
    <View testID='rankings-page' class='flex-1 min-h-0' style={{ gap: tvSpace('heading') }}>
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('xs') }}>
        <UiText role='page'>{rankingTitle(props.rankings)}</UiText>
        <View class='flex-row flex-wrap items-center' style={{ gap: space('sm') }}>
          {props.sourceFilter}
          <If when={props.rankings.stale()}>
            <UiText role='meta' tone='muted'>
              {props.rankings.error() ? t('rankings.staleError') : t('rankings.switching')}
            </UiText>
          </If>
        </View>
      </View>
      <View class='flex-1 min-h-0 flex-row' style={{ gap: tvSpace('page') }}>
        <View class='min-h-0' style={{ width: fontScale() >= 1.25 ? 216 : 176, flexShrink: 0 }}>
          <If
            when={props.rankings.groups().length > 0}
            else={
              <If when={unknown()}>
                <RankingsToolbarSkeleton />
              </If>
            }
          >
            <RankingsToolbar
              groups={props.rankings.groups()}
              collection={props.rankings.key()}
              active={props.active}
              onChange={props.rankings.change}
              onSource={props.onSource}
              onNavigate={props.onNavigate}
              onPrimary={primaryRef}
            />
          </If>
        </View>
        <View class='flex-1 min-h-0' style={{ gap: tvSpace('heading') }}>
          <If when={props.rankings.loading() && !props.rankings.data() && !props.rankings.error()}>
            <RankingsPending />
          </If>
          <If when={props.rankings.error() && (!props.rankings.data() || props.rankings.stale())}>
            <Notice error message={props.rankings.error()} retry={props.rankings.retry} />
          </If>
          <If when={props.rankings.data() && !props.rankings.data()!.items.length}>
            <View
              class='items-start rounded-xl bg-surface-subtle'
              style={{ gap: space('sm'), padding: space('md') }}
            >
              <UiText role='title'>{t('rankings.emptyTitle')}</UiText>
              <UiText role='meta' tone='muted' lines={2}>
                {props.rankings.data()?.has_more
                  ? t('rankings.emptyPage')
                  : t('rankings.emptyDetail')}
              </UiText>
              <Button
                class={tvFocusClass()}
                variant='ghost'
                testID='ranking-empty-switch'
                onPress={switchBoard}
                accessibilityLabel={t('rankings.switch')}
              >
                {t('rankings.switch')}
              </Button>
            </View>
          </If>
          <If when={props.rankings.data()}>
            <ContentArrival class='flex-1 min-h-0'>
              <RankingsList
                rankings={props.rankings}
                active={props.active}
                onOpen={props.onOpen}
                onActor={props.onActor}
                onSource={props.onSource}
                onNavigate={props.onNavigate}
                focusGuard={props.focusGuard}
                pagination={paging}
                footer={
                  <BrowsePaginationTail
                    paging={paging}
                    testID='ranking-more'
                    focusGuard={props.focusGuard}
                  />
                }
              />
            </ContentArrival>
          </If>
        </View>
      </View>
    </View>
  );
}
