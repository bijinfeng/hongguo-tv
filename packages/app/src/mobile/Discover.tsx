import { cleanup, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Calendar as CalendarIcon, Filter, Search, TrendingUp } from 'nsh-icon-lucide';

import {
  MOBILE_RADIUS,
  MobileButton,
  mobileCardStyle,
  MobileChoiceChips,
  MobileEmpty,
  MobileFilterBar,
  MobileFilterCard,
  MobileIconButton,
  MobilePosterCard,
  MobileSearchPill,
  MobileSheet,
  MobileText,
  Notice,
} from '../../../ui/src/mobile';
import { BrowsePaginationTail } from './LoadMore';
import { createDiscoverPage, discoverDimensions } from '../pages/Discover';
import { PageScroll } from './PageScroll';
import { bindBrowsePagination } from './browse-pagination';
import { MobileFilterToast } from './FilterToast';
import { isLandscapePhone } from './layout';
import { dramaIdentity } from '../content-identity';
import { dramaTitle } from '../content-labels';
import type { Store } from '../store';

const ALL = '__all__';
const optionValue = (value: string) => (value === '' ? ALL : value);
const selectionValue = (value: string) => (value === ALL ? '' : value);

export function Discover(props: { store: Store }) {
  const page = createDiscoverPage(props.store);
  const paging = bindBrowsePagination(page.paging);
  const category = page.category;
  let capture: (() => void) | undefined;
  const landscape = () => isLandscapePhone();
  const filtersOpen = signal(false);
  const draft = signal<Record<string, string>>({});
  const toast = signal('');
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (toastTimer !== undefined) clearTimeout(toastTimer);
  });
  const gridWidth = signal(0);
  const columns = () => landscape() ? 5 : 2;
  const gridGap = () => landscape() ? 10 : 12;
  const cardWidth = () => {
    const width = gridWidth();
    const count = columns();
    return width > 0 ? (width - gridGap() * (count - 1)) / count : '48%' as const;
  };
  const genre = discoverDimensions.find((dimension) => dimension.key === 'category_dim_theme')
    ?? discoverDimensions[0];
  const genres = () => category.choices(genre.key);
  const chips = (dimension: (typeof discoverDimensions)[number], testIDPrefix?: string) =>
    category.choices(dimension.key).map((choice, index) => ({
      value: optionValue(choice.value),
      label: choice.title,
      ...(testIDPrefix ? { testID: `${testIDPrefix}-${index}` } : {}),
    }));
  const selected = (dimension: (typeof discoverDimensions)[number]) =>
    optionValue(category.selection()[dimension.key] ?? '');
  const currentDraft = () => {
    const next: Record<string, string> = {};
    for (const dimension of discoverDimensions) {
      next[dimension.key] = selected(dimension);
    }
    return next;
  };
  const draftValue = (dimension: (typeof discoverDimensions)[number]) =>
    draft()[dimension.key] ?? selected(dimension);
  const filterInfo = (values: Record<string, string>) => {
    const labels: string[] = [];
    for (const dimension of discoverDimensions) {
      const value = values[dimension.key] ?? ALL;
      if (value === ALL) continue;
      const label = chips(dimension).find((choice) => choice.value === value)?.label ?? value;
      labels.push(label);
    }
    return { count: labels.length, summary: labels.join(' · ') };
  };
  const appliedInfo = () => filterInfo(currentDraft());
  const draftInfo = () => filterInfo(draft());
  const summaryText = () => {
    const info = appliedInfo();
    return info.count
      ? t('mobile.filter.selectedSummary', { count: info.count, summary: info.summary })
      : undefined;
  };
  const openFilters = () => {
    draft.set(currentDraft());
    filtersOpen.set(true);
  };
  const clearFilters = () => {
    if (!props.store.activePage('discover')) return;
    props.store.noteFocusIntent();
    page.clearFilters();
    filtersOpen.set(false);
  };
  const clearApplied = () => {
    if (!props.store.activePage('discover')) return;
    for (const dimension of discoverDimensions) {
      if ((category.selection()[dimension.key] ?? '') !== '') {
        category.change(dimension.key, '');
      }
    }
    filtersOpen.set(false);
  };
  const notify = (message: string) => {
    toast.set(message);
    if (toastTimer !== undefined) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = undefined;
      toast.set('');
    }, 1800);
  };
  const applyDraft = () => {
    const values = draft();
    for (const dimension of discoverDimensions) {
      const value = selectionValue(values[dimension.key] ?? ALL);
      if ((category.selection()[dimension.key] ?? '') !== value) {
        category.change(dimension.key, value);
      }
    }
    const info = draftInfo();
    filtersOpen.set(false);
    notify(
      info.count
        ? t('mobile.filter.appliedSummary', { summary: info.summary })
        : t('mobile.filter.applied'),
    );
  };
  const selectedGenreLabel = () => {
    const theme = category.selection().category_dim_theme;
    if (theme) {
      return category.choices('category_dim_theme').find((choice) => choice.value === theme)?.title;
    }
    const kind = category.selection().genre;
    if (kind) {
      return category.choices('genre').find((choice) => choice.value === kind)?.title;
    }
    return undefined;
  };
  const cardCaption = (item: {
    episode_count?: number;
    tags?: string[];
  }) => {
    const count = item.episode_count ?? 0;
    const tag = item.tags?.find((value) => value.trim().length > 0) ?? selectedGenreLabel();
    if (count > 0 && tag) {
      return t('mobile.discover.captionWithGenre', { count, genre: tag });
    }
    if (count > 0) return t('mobile.discover.caption', { count });
    return tag;
  };
  const header = () =>
    landscape()
      ? (
        <View class='flex-row items-center' style={{ gap: 10, height: 44 }}>
          <MobileText role='page'>{t('mobile.tabs.discover')}</MobileText>
          <View class='flex-1 min-w-0'>
            <MobileSearchPill
              compact
              placeholder={t('mobile.discover.searchPlaceholder')}
              testID='discover-search'
              onPress={() => props.store.openSearch()}
            />
          </View>
          <MobileButton
            icon={TrendingUp}
            variant='outline'
            size='sm'
            label={t('nav.rankings')}
            testID='discover-rankings'
            style={{ paddingHorizontal: 14 }}
            onPress={() => props.store.navigate('rankings')}
          />
          <MobileButton
            icon={CalendarIcon}
            variant='outline'
            size='sm'
            label={t('nav.calendar')}
            testID='discover-calendar'
            style={{ paddingHorizontal: 14 }}
            onPress={() => props.store.navigate('calendar')}
          />
        </View>
      )
      : (
        <View class='flex-row items-center justify-between' style={{ gap: 12 }}>
          <MobileText role='page'>{t('mobile.tabs.discover')}</MobileText>
          <View class='flex-row items-center' style={{ gap: 8 }}>
            <MobileIconButton
              icon={TrendingUp}
              label={t('nav.rankings')}
              variant='soft'
              testID='discover-rankings'
              onPress={() => props.store.navigate('rankings')}
            />
            <MobileIconButton
              icon={CalendarIcon}
              label={t('nav.calendar')}
              variant='soft'
              testID='discover-calendar'
              onPress={() => props.store.navigate('calendar')}
            />
          </View>
        </View>
      );
  const activeSummary = () => summaryText();
  return (
    <View class='flex-1 min-h-0'>
      <PageScroll
        testID='discover-scroll'
        rail
        gap={landscape() ? 10 : 22}
        onScrollSettled={() => capture?.()}
      >
        {header()}
        <If when={!landscape()}>
          <MobileSearchPill
            placeholder={t('mobile.discover.searchPlaceholder')}
            testID='discover-search'
            onPress={() => props.store.openSearch()}
          />
        </If>
        <If when={genres().length > 1}>
          <MobileChoiceChips
            singleRow
            bleed={!landscape()}
            accessibilityLabel={genre.label}
            value={selected(genre)}
            options={chips(genre)}
            onChange={(value) => category.change(genre.key, selectionValue(value))}
            testID='discover-genres'
          />
        </If>
        <If
          when={landscape() || appliedInfo().count > 0}
          else={
            <MobileFilterCard
              icon={Filter}
              title={t('mobile.discover.filterAction')}
              subtitle={activeSummary()}
              accessibilityLabel={activeSummary()
                ? `${t('mobile.discover.filterAction')} · ${activeSummary()}`
                : t('mobile.discover.filterAction')}
              testID='discover-filter'
              onPress={openFilters}
            />
          }
        >
          <MobileFilterBar
            icon={Filter}
            title={t('mobile.discover.filterAction')}
            summary={activeSummary()}
            clearLabel={appliedInfo().count ? t('mobile.filter.clear') : undefined}
            clearTestID='discover-filter-clear'
            summaryTestID='discover-filter-summary'
            accessibilityLabel={activeSummary()
              ? `${t('mobile.discover.filterAction')} · ${activeSummary()}`
              : t('mobile.discover.filterAction')}
            testID='discover-filter'
            onClear={clearApplied}
            onPress={openFilters}
          />
        </If>
        <If when={page.pending()}>
          <View
            testID='category-pending'
            style={[
              mobileCardStyle({ radius: MOBILE_RADIUS.cardLarge }),
              { padding: 24, alignItems: 'center' },
            ]}
          >
            <MobileText role='body' tone='muted'>{t('browse.loading')}</MobileText>
          </View>
        </If>
        <If when={!!category.error()}>
          <Notice error message={category.error() ?? ''} retry={category.retry} />
        </If>
        <If when={page.empty()}>
          <MobileEmpty
            icon={Search}
            title={page.emptyTitle()}
            actionLabel={page.hasFilters() ? t('browse.clearFilters') : undefined}
            onAction={clearFilters}
            testID='discover-empty'
          />
        </If>
        <View
          testID='category-results'
          class='flex-row flex-wrap'
          style={{ columnGap: gridGap(), rowGap: landscape() ? 12 : 18 }}
          onLayout={({ bounds }) => {
            gridWidth.set(bounds.size.width);
            capture?.();
          }}
        >
          <Each of={category.data()?.items ?? []} key={(item) => dramaIdentity(item)}>
            {(item) => (
              <MobilePosterCard
                density='wide'
                compact={landscape()}
                width={cardWidth()}
                title={dramaTitle(item().title)}
                cover={item().cover_fallback || item().cover}
                caption={cardCaption(item())}
                testID={`category-poster-${item().series_id}`}
                onPress={() => {
                  category.selected.set(item().series_id);
                  props.store.open(item(), () => {});
                }}
              />
            )}
          </Each>
        </View>
        <BrowsePaginationTail
          paging={paging}
          testID='category-more'
          focusGuard={props.store.focusGuard}
        />
        <MobileSheet
          open={filtersOpen()}
          onOpenChange={(open) => {
            if (!open) props.store.noteFocusIntent();
            filtersOpen.set(open);
          }}
          title={t('mobile.discover.filterTitle')}
          subtitle={t('mobile.tabs.discover')}
          closeLabel={t('ui.action.close')}
          testID='discover-filter-sheet'
          footer={
            <View class='flex-row' style={{ gap: 10 }}>
              <View style={{ width: 112 }}>
                <MobileButton
                  label={t('mobile.filter.reset')}
                  variant='cream'
                  size='lg'
                  disabled={draftInfo().count === 0}
                  testID='category-clear'
                  onPress={() => draft.set(currentDraftAll())}
                  class='w-full'
                />
              </View>
              <View class='flex-1 min-w-0'>
                <MobileButton
                  label={draftInfo().count
                    ? t('mobile.filter.viewResultsCount', { count: draftInfo().count })
                    : t('mobile.filter.viewResults')}
                  variant='accent'
                  size='lg'
                  testID='discover-filter-done'
                  onPress={applyDraft}
                  class='w-full'
                />
              </View>
            </View>
          }
        >
          <Each of={discoverDimensions} key={(dimension) => dimension.key}>
            {(dimension) => (
              <View style={{ gap: 8 }} testID={`filter-${dimension().key}`}>
                <MobileText role='caption' tone='muted' weight='semibold'>
                  {dimension().label}
                </MobileText>
                <MobileChoiceChips
                  accessibilityLabel={dimension().label}
                  value={draftValue(dimension())}
                  options={chips(dimension(), `filter-${dimension().key}`)}
                  onChange={(value) => {
                    props.store.noteFocusIntent();
                    draft.update((current) => ({ ...current, [dimension().key]: value }));
                  }}
                  testID={`filter-${dimension().key}-choices`}
                />
              </View>
            )}
          </Each>
        </MobileSheet>
      </PageScroll>
      <If when={!!toast()}>
        <MobileFilterToast testID='discover-filter-applied' message={toast()} />
      </If>
    </View>
  );
}

function currentDraftAll() {
  const next: Record<string, string> = {};
  for (const dimension of discoverDimensions) next[dimension.key] = ALL;
  return next;
}
