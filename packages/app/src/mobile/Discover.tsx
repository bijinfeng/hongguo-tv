import { cleanup, signal, View } from 'nsh';
import { t } from 'nsh/i18n';
import { Calendar as CalendarIcon, Filter, Search, TrendingUp } from 'nsh-icon-lucide';
import { Notice } from '../../../ui/src/index';
import {
  MOBILE_PILL,
  MOBILE_RADIUS,
  MobileButton,
  mobileCardStyle,
  MobileChoiceChips,
  MobileEmpty,
  MobileFilterCard,
  MobileGlass,
  MobileIconButton,
  MobilePosterCard,
  MobileSearchPill,
  MobileSheet,
  MobileText,
} from '../../../ui/src/mobile';
import { BrowsePaginationTail } from '../LoadMore';
import { createDiscoverPage, discoverDimensions } from '../pages/Discover';
import { PageScroll } from './PageScroll';
import { dramaIdentity } from '../content-identity';
import { dramaTitle } from '../content-labels';
import type { Store } from '../store';

const ALL = '__all__';
const optionValue = (value: string) => (value === '' ? ALL : value);
const selectionValue = (value: string) => (value === ALL ? '' : value);

export function Discover(props: { store: Store }) {
  const page = createDiscoverPage(props.store);
  const category = page.category;
  let capture: (() => void) | undefined;
  const filtersOpen = signal(false);
  const draft = signal<Record<string, string>>({});
  const applied = signal(false);
  let appliedTimer: ReturnType<typeof setTimeout> | undefined;
  cleanup(() => {
    if (appliedTimer !== undefined) clearTimeout(appliedTimer);
  });
  const gridWidth = signal(0);
  const cardWidth = () => {
    const width = gridWidth();
    return width > 0 ? (width - 12) / 2 : '48%' as const;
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
  const draftHasFilters = () => Object.values(draft()).some((value) => value !== ALL);
  const openFilters = () => {
    draft.set(currentDraft());
    filtersOpen.set(true);
  };
  const applyDraft = () => {
    const values = draft();
    for (const dimension of discoverDimensions) {
      const value = selectionValue(values[dimension.key] ?? ALL);
      if ((category.selection()[dimension.key] ?? '') !== value) {
        category.change(dimension.key, value);
      }
    }
    filtersOpen.set(false);
    applied.set(true);
    if (appliedTimer !== undefined) clearTimeout(appliedTimer);
    appliedTimer = setTimeout(() => {
      appliedTimer = undefined;
      applied.set(false);
    }, 1800);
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
  return (
    <View class='flex-1 min-h-0'>
      <PageScroll testID='discover-scroll' onScrollSettled={() => capture?.()}>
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
        <MobileSearchPill
          placeholder={t('mobile.discover.searchPlaceholder')}
          testID='discover-search'
          onPress={() => props.store.navigate('search')}
        />
        <If when={genres().length > 1}>
          <MobileChoiceChips
            singleRow
            bleed
            accessibilityLabel={genre.label}
            value={selected(genre)}
            options={chips(genre)}
            onChange={(value) => category.change(genre.key, selectionValue(value))}
            testID='discover-genres'
          />
        </If>
        <MobileFilterCard
          icon={Filter}
          title={t('mobile.discover.filterTitle')}
          subtitle={t('mobile.discover.filterHint')}
          action={t('mobile.discover.filterAction')}
          testID='discover-filter'
          onPress={openFilters}
        />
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
            onAction={page.clearFilters}
            testID='discover-empty'
          />
        </If>
        <View
          testID='category-results'
          class='flex-row flex-wrap'
          style={{ columnGap: 12, rowGap: 18 }}
          onLayout={({ bounds }) => {
            gridWidth.set(bounds.size.width);
            capture?.();
          }}
        >
          <Each of={category.data()?.items ?? []} key={(item) => dramaIdentity(item)}>
            {(item) => (
              <MobilePosterCard
                density='wide'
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
          paging={page.paging}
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
          subtitle={t('mobile.discover.sheetSubtitle')}
          closeLabel={t('ui.action.close')}
          testID='discover-filter-sheet'
          footer={
            <View class='flex-row' style={{ gap: 10 }}>
              <View class='flex-1'>
                <MobileButton
                  label={t('mobile.discover.reset')}
                  variant='cream'
                  size='lg'
                  disabled={!draftHasFilters()}
                  testID='category-clear'
                  onPress={() => draft.set(currentDraftAll())}
                  class='w-full'
                />
              </View>
              <View class='flex-1'>
                <MobileButton
                  label={t('mobile.discover.viewResults')}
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
      <If when={applied()}>
        <View
          testID='discover-filter-applied'
          style={{
            position: 'absolute',
            top: 92,
            left: 0,
            right: 0,
            alignItems: 'center',
            zIndex: 5,
            pointerEvents: 'none',
          }}
        >
          <MobileGlass
            radius={MOBILE_PILL}
            style={{ paddingHorizontal: 16, paddingVertical: 10 }}
          >
            <MobileText role='meta' weight='semibold'>{t('mobile.discover.applied')}</MobileText>
          </MobileGlass>
        </View>
      </If>
    </View>
  );
}

function currentDraftAll() {
  const next: Record<string, string> = {};
  for (const dimension of discoverDimensions) next[dimension.key] = ALL;
  return next;
}
