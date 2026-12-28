import { cleanup, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Filter, TrendingUp } from 'nsh-icon-lucide';
import { Notice } from '../../../ui/src/index';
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
  MobileTextButton,
} from '../../../ui/src/mobile';
import { PageScroll } from './PageScroll';
import { MobilePageHeader } from './PageHeader';
import { MobileProviderFilter } from './ProviderFilter';
import { MobileFilterToast } from './FilterToast';
import { actorName, dramaTitle } from '../content-labels';
import { HONGGUO_PROVIDER_ID } from '../content-identity';
import {
  type RankingChoices,
  rankingGroups,
  type RankingSelection,
  rankingTestID,
} from '../rankings';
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
  const draft = signal<RankingSelection>({});
  const toast = signal('');
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (toastTimer !== undefined) clearTimeout(toastTimer);
  });
  const visibleGroups = (values: RankingSelection) =>
    rankingGroups(rankings.ranks(), values).filter((group) => group.options.length > 1);
  const filterGroups = () => visibleGroups(rankings.selection());
  const draftGroups = () => visibleGroups(draft());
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
  const filterInfo = (values: RankingSelection) => {
    const groups = visibleGroups(values);
    const defaults = visibleGroups({});
    const defaultRoot = defaults.find((group) => group.dimension === 'rank')?.value;
    const base = values.rank !== undefined
      ? visibleGroups({ rank: values.rank })
      : defaults;
    const active = groups.filter((group) => {
      if (group.dimension === 'rank') return group.value !== defaultRoot;
      const baseGroup = base.find((candidate) => candidate.id === group.id);
      return group.value !== undefined && group.value !== baseGroup?.value;
    });
    const labels: string[] = [];
    for (const group of active) {
      const label = group.options.find((option) => option.id === group.value)?.label;
      if (label && !labels.includes(label)) labels.push(label);
    }
    return { count: active.length, summary: labels.join(' · ') };
  };
  const appliedInfo = () => filterInfo(rankings.selection());
  const draftInfo = () => filterInfo(draft());
  const activeSummary = () => {
    const info = appliedInfo();
    return info.count
      ? t('mobile.filter.selectedSummary', { count: info.count, summary: info.summary })
      : undefined;
  };
  const openFilters = () => {
    draft.set({ ...rankings.selection() });
    filtersOpen.set(true);
  };
  const clearFilters = () => {
    rankings.applySelection({});
    filtersOpen.set(false);
  };
  const pickDraft = (group: RankingChoices, value: string) => {
    if (group.value === value) return;
    const next: RankingSelection = { ...draft() };
    next[group.dimension] = value;
    if (group.dimension !== 'rank') {
      const root = visibleGroups(next).find((candidate) => candidate.dimension === 'rank')?.value;
      if (root !== undefined) next.rank = root;
    }
    if (group.dimension === 'rank_panel') {
      const sub = visibleGroups(next)
        .filter((candidate) => candidate.dimension === 'rank_sub' && candidate.value !== undefined)
        .at(-1)?.value;
      if (sub !== undefined) next.rank_sub = sub;
    }
    if (group.dimension === 'rank') {
      delete next.rank_sub;
      delete next.rank_panel;
    } else if (group.dimension === 'rank_sub') {
      delete next.rank_panel;
    }
    draft.set(next);
  };
  const applyDraft = () => {
    const current = draftInfo();
    rankings.applySelection({ ...draft() });
    filtersOpen.set(false);
    toast.set(
      current.count
        ? t('mobile.filter.appliedSummary', { summary: current.summary })
        : t('mobile.filter.applied'),
    );
    if (toastTimer !== undefined) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = undefined;
      toast.set('');
    }, 1800);
  };
  const top = () => items().slice(0, 3);
  const rest = () => items().slice(3);
  const providers = () => props.store.pageProviderOptions('rankings');
  return (
    <View class='flex-1 min-h-0'>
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
                badge={appliedInfo().count}
                testID='rankings-filter'
                onPress={openFilters}
              />
            </If>
          }
        />
        <View class='flex-row items-baseline justify-between' style={{ gap: 10 }}>
          <MobileText role='page'>{t('mobile.rankings.title')}</MobileText>
          <MobileText role='caption' tone='muted'>{t('mobile.rankings.updated')}</MobileText>
        </View>
        <If when={providers().length > 1}>
          <MobileProviderFilter
            value={rankings.provider()}
            items={providers()}
            onChange={(value) => {
              props.store.noteFocusIntent();
              props.store.setPageProvider('rankings', value);
            }}
            testID='rankings-provider'
          />
        </If>
        <If when={appliedInfo().count > 0}>
          <View
            testID='rankings-filter-summary'
            class='flex-row items-center'
            style={[
              mobileCardStyle({ radius: 12 }),
              { paddingLeft: 12, paddingRight: 4, paddingVertical: 2, gap: 6 },
            ]}
          >
            <MobileText role='caption' tone='muted' lines={1} class='flex-1 min-w-0'>
              {activeSummary() ?? ''}
            </MobileText>
            <MobileTextButton
              label={t('mobile.filter.clear')}
              testID='rankings-filter-clear'
              onPress={clearFilters}
            />
          </View>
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
                    <MobileText role='meta' weight='semibold' lines={1}>
                      {current().title}
                    </MobileText>
                    <If when={!!current().meta}>
                      <MobileText role='caption' tone='muted' lines={1}>
                        {current().meta}
                      </MobileText>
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
        <MobileSheet
          open={filtersOpen()}
          onOpenChange={(open) => filtersOpen.set(open)}
          title={t('mobile.rankings.filterTitle')}
          subtitle={t('mobile.rankings.title')}
          closeLabel={t('ui.action.close')}
          testID='rankings-filter-sheet'
          footer={
            <View class='flex-row' style={{ gap: 10 }}>
              <View style={{ width: 112 }}>
                <MobileButton
                  variant='cream'
                  size='lg'
                  label={t('mobile.filter.reset')}
                  disabled={draftInfo().count === 0}
                  testID='rankings-filter-reset'
                  onPress={() => draft.set({})}
                  class='w-full'
                />
              </View>
              <View class='flex-1 min-w-0'>
                <MobileButton
                  variant='accent'
                  size='lg'
                  label={draftInfo().count
                    ? t('mobile.filter.viewResultsCount', { count: draftInfo().count })
                    : t('mobile.filter.viewResults')}
                  testID='rankings-filter-done'
                  onPress={applyDraft}
                  class='w-full'
                />
              </View>
            </View>
          }
        >
          <Each of={draftGroups()} key={(group) => group.id}>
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
                    onChange={(value) => pickDraft(group(), value)}
                  />
                </View>
              </If>
            )}
          </Each>
        </MobileSheet>
      </PageScroll>
      <If when={!!toast()}>
        <MobileFilterToast testID='rankings-filter-applied' message={toast()} />
      </If>
    </View>
  );
}
