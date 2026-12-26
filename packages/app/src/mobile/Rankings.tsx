import { signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Filter, TrendingUp } from 'nsh-icon-lucide';
import { Notice, ProviderFilter } from '../../../ui/src/index';
import {
  MOBILE_RADIUS,
  MobileButton,
  MobileCardGroup,
  mobileCardStyle,
  MobileChoiceChips,
  MobileCover,
  MobileEmpty,
  MobileIconButton,
  MobileListRow,
  MobileSheet,
  MobileText,
} from '../../../ui/src/mobile';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
import { actorName, dramaTitle } from '../content-labels';
import { HONGGUO_PROVIDER_ID } from '../content-identity';
import { rankingTestID } from '../rankings';
import type { RankItem } from '../../../core-client/src/index';
import type { Store } from '../store';

type RankEntryInfo = {
  title: string;
  cover?: string;
  meta?: string;
  testID: string;
  open: () => void;
};

export function Rankings(props: { store: Store }) {
  const rankings = props.store.rankings;
  const filtersOpen = signal(false);
  const filterGroups = () => rankings.groups().filter((group) => group.options.length > 1);
  const items = () => rankings.data()?.items ?? [];
  const info = (item: RankItem): RankEntryInfo => {
    if (item.entry.kind === 'drama') {
      const drama = item.entry.drama;
      const count = drama.episode_count;
      return {
        title: dramaTitle(drama.title),
        cover: drama.cover_fallback || drama.cover,
        meta: count ? t('mobile.card.episodes', { count }) : undefined,
        testID: rankingTestID(item),
        open: () => props.store.open(drama),
      };
    }
    const actor = item.entry.actor;
    const provider = actor.provider_id ?? HONGGUO_PROVIDER_ID;
    return {
      title: actorName(actor.name),
      cover: actor.avatar,
      meta: t('detail.cast'),
      testID: rankingTestID(item),
      open: () => props.store.openActor(actor.id, actor.name, undefined, provider),
    };
  };
  const top = () => items().slice(0, 3);
  const rest = () => items().slice(3);
  const providers = () => props.store.pageProviderOptions('rankings');
  return (
    <PageScroll testID='rankings-page'>
      <MobilePageHeader
        store={props.store}
        title={t('mobile.rankings.title')}
        testID='rankings'
        action={
          <If when={filterGroups().length > 0}>
            <MobileIconButton
              icon={Filter}
              label={t('mobile.rankings.filterTitle')}
              variant='plain'
              size='md'
              testID='rankings-filter'
              onPress={() => filtersOpen.set(true)}
            />
          </If>
        }
      />
      <View class='flex-row items-baseline justify-between' style={{ gap: 10 }}>
        <MobileText role='page'>{t('mobile.rankings.title')}</MobileText>
        <MobileText role='caption' tone='muted'>{t('mobile.rankings.updated')}</MobileText>
      </View>
      <If when={providers().length > 1}>
        <ProviderFilter
          value={rankings.provider()}
          items={providers()}
          onChange={(value) => props.store.setPageProvider('rankings', value)}
          testID='rankings-provider'
          onSource={props.store.rememberSource}
          onNavigate={props.store.noteFocusIntent}
        />
      </If>
      <If when={rankings.loading() && !rankings.data()}>
        <View
          testID='rankings-pending'
          style={[
            mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
            { padding: 24, alignItems: 'center' },
          ]}
        >
          <MobileText role='body' tone='muted'>{t('rankings.loading')}</MobileText>
        </View>
      </If>
      <If when={!!rankings.error()}>
        <Notice error message={rankings.error()} retry={() => void rankings.retry()} />
      </If>
      <If when={rankings.stale() && !!rankings.data()}>
        <MobileText role='caption' tone='muted'>{t('rankings.staleError')}</MobileText>
      </If>
      <If when={rankings.data() && items().length === 0}>
        <MobileEmpty
          icon={TrendingUp}
          title={t('rankings.emptyTitle')}
          description={t('rankings.emptyDetail')}
          testID='rankings-empty'
        />
      </If>
      <If when={top().length > 0}>
        <View class='flex-row items-end' style={{ gap: 10 }} testID='rankings-podium'>
          <Each of={top()} key={(item) => info(item).testID}>
            {(item) => {
              const current = () => info(item());
              const rank = () => info(item()).testID && top().indexOf(item()) + 1;
              return (
                <View
                  testID={current().testID}
                  role='button'
                  accessibilityLabel={current().title}
                  onPress={current().open}
                  class='flex-1 min-w-0'
                  style={{ gap: 6 }}
                >
                  <View class='relative w-full'>
                    <MobileCover
                      src={current().cover}
                      title={current().title}
                      radius={MOBILE_RADIUS.posterWide}
                      aspectRatio={0.72}
                    />
                    <View
                      class='absolute items-center justify-center'
                      style={{
                        top: 8,
                        left: 8,
                        width: 26,
                        height: 26,
                        borderRadius: 9999,
                        backgroundColor: '#FFFFFF',
                        boxShadow: [{ x: 0, y: 4, blur: 10, color: 'rgba(0,0,0,0.22)' }],
                      }}
                    >
                      <MobileText role='meta' tone='accent' weight='bold'>
                        {String(rank())}
                      </MobileText>
                    </View>
                  </View>
                  <MobileText role='meta' weight='semibold' lines={1}>{current().title}</MobileText>
                  <If when={!!current().meta}>
                    <MobileText role='caption' tone='muted' lines={1}>{current().meta}</MobileText>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </If>
      <If when={rest().length > 0}>
        <MobileCardGroup testID='rankings-list'>
          <Each of={rest()} key={(item) => info(item).testID}>
            {(item) => {
              const current = () => info(item());
              const rank = () => rest().indexOf(item()) + 4;
              return (
                <MobileListRow
                  divided={rank() > 4}
                  testID={current().testID}
                  title={current().title}
                  meta={item().heat
                    ? [current().meta, item().heat].filter(Boolean).join(' · ')
                    : current().meta}
                  cover={current().cover}
                  leading={
                    <View style={{ width: 24, alignItems: 'center' }}>
                      <MobileText role='section' tone={rank() === 4 ? 'accent' : 'muted'} serif>
                        {String(rank())}
                      </MobileText>
                    </View>
                  }
                  onPress={current().open}
                />
              );
            }}
          </Each>
        </MobileCardGroup>
      </If>
      <If when={rankings.data()?.has_more}>
        <MobileButton
          variant='outline'
          label={t('browse.loadMore.more')}
          loading={rankings.loading()}
          testID='rankings-more'
          onPress={() => void rankings.loadMore()}
        />
      </If>
      <MobileText role='caption' tone='muted'>{t('mobile.rankings.footnote')}</MobileText>
      <MobileSheet
        open={filtersOpen()}
        onOpenChange={(open) => filtersOpen.set(open)}
        title={t('mobile.rankings.filterTitle')}
        closeLabel={t('ui.action.close')}
        testID='rankings-filter-sheet'
        footer={
          <MobileButton
            variant='accent'
            label={t('mobile.common.done')}
            testID='rankings-filter-done'
            onPress={() => filtersOpen.set(false)}
            class='w-full'
          />
        }
      >
        <Each of={filterGroups()} key={(group) => group.id}>
          {(group) => (
            <If when={group().options.length > 1}>
              <View style={{ gap: 8 }} testID={`ranking-filter-${group().id}`}>
                <MobileText role='caption' tone='muted' weight='semibold'>
                  {group().label}
                </MobileText>
                <MobileChoiceChips
                  accessibilityLabel={group().label}
                  value={group().value ?? ''}
                  options={group().options.map((option) => ({
                    value: option.id,
                    label: option.label,
                  }))}
                  onChange={(value) => rankings.change(group().id, value)}
                />
              </View>
            </If>
          )}
        </Each>
      </MobileSheet>
    </PageScroll>
  );
}
