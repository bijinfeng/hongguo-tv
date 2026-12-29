import { t } from 'nsh/i18n';
import { Button, Checkbox, Sheet, SheetContent, Tabs, TabsList, TabsTrigger } from 'nsh-ui';
import {
  Cover,
  Notice,
  ProviderFilter,
  ProviderNotice,
  radius,
  RemoteFocusScope,
  ResultCard,
  space,
  tvFocusClass,
  tvSpace,
} from '../../../ui/src/tv';
import { fontScale, List, Scroll, signal, View, type ViewRef } from 'nsh';
import { LibrarySyncNotice } from './LibrarySyncNotice';
import { dramaTitle } from '../content-labels';
import { PageFrame } from './PageFrame';
import { businessCover } from '../business-row';
import {
  historyItemTestID,
  historyLabel,
  type LibraryItem,
  libraryTabs,
} from '../pages/history/model';
import { createHistoryPageState, type HistoryPageState } from './history-state';
import {
  createHistoryRow,
  HistoryConfirmation,
  HistoryManageBar,
  HistoryOperation,
  HistoryRowActions,
  HistoryRowSummary,
  LibraryStatus,
  WatchStatisticsPanel,
} from './history-views';

import type { Store } from '../store';

/**
 * TV history composition. The tab row and the page's actions share one bar and the list is its
 * own scroll lane. The page keeps no heading: the tab row already says which group this is, and
 * the header bar lights 我的.
 */
export function History(props: { store: Store }) {
  const page = createHistoryPageState(props);
  const width = signal(0);
  const columns = () =>
    page.entries().length > 1 && width() >= 2 * 360 * fontScale() + tvSpace('heading') ? 2 : 1;
  let statisticsClose: ViewRef | undefined;
  return (
    <>
      <PageFrame testID='history-page'>
        <View
          testID='history-toolbar'
          class='flex-row flex-wrap items-center justify-between'
          style={{ gap: tvSpace('control') }}
        >
          <Tabs
            testID='library-tabs'
            value={page.category()}
            onChange={({ value }) => page.changeKind(value)}
          >
            <TabsList accessibilityLabel={t('library.tabs.label')}>
              <Each of={libraryTabs()} key={(option) => option.value}>
                {(option) => (
                  <TabsTrigger
                    value={option().value}
                    testID={`library-tabs-${option().value}`}
                    class={tvFocusClass('chip')}
                  >
                    {option().title}
                  </TabsTrigger>
                )}
              </Each>
            </TabsList>
          </Tabs>
          <View
            class='flex-row flex-wrap items-center justify-between'
            style={{ gap: space('md') }}
          >
            <View class='flex-row flex-wrap' style={{ gap: space('xs') }}>
              <Button
                class={tvFocusClass()}
                variant='ghost'
                size='lg'
                testID='history-statistics'
                ref={page.statisticsRef}
                onPress={page.toggleStatistics}
                accessibilityLabel={t(
                  page.statisticsOpen() ? 'history.stats.hideStats' : 'history.stats.title',
                )}
              >
                {t(page.statisticsOpen() ? 'history.stats.hideStats' : 'history.stats.title')}
              </Button>
              <Button
                class={tvFocusClass()}
                variant='outline'
                size='lg'
                testID='history-manage'
                ref={(ref) => page.register('manage', ref)}
                disabled={!page.enabled() || (!page.managing() && !page.entries().length)}
                onPress={() => void page.toggleManaging()}
                accessibilityLabel={t(
                  page.managing() ? 'library.action.done' : 'library.action.manage',
                )}
              >
                {t(page.managing() ? 'library.action.done' : 'library.action.manage')}
              </Button>
            </View>
          </View>
        </View>
        <ProviderFilter
          label={t('library.filter.label')}
          value={page.providerFilter()}
          items={page.providerOptions()}
          onChange={page.changeProvider}
          onNavigate={props.store.noteFocusIntent}
          onSource={(restore) => props.store.rememberSource(restore)}
          testID='history-provider'
        />
        <LibrarySyncNotice
          store={props.store}
          active={page.present()}
          testID='history-library-sync'
        />
        <If when={page.otherBusy()}>
          <Notice message={t('library.otherBusy')} />
        </If>
        <If when={page.operationMessage() || page.localError()}>
          <HistoryOperation page={page}>
            <Notice
              message={page.localError() || page.operationMessage()}
              error={!!page.localError() || page.operation()?.status !== 'pending'}
            />
          </HistoryOperation>
        </If>
        {/* The lane scrolls itself, so it reports its own resting position. */}
        <List
          ref={page.list}
          onLayout={(event) => {
            width.set(event.bounds.size.width);
            page.onLayout();
          }}
          onScroll={page.captureAnchor}
          testID='history-list'
          viewport='own'
          each={page.entries()}
          numColumns={columns()}
          header={page.managing()
              || props.store.library.loading()
              || props.store.library.error()
              || !page.entries().length
            ? () => (
              <View style={{ gap: tvSpace('heading'), paddingBottom: tvSpace('heading') }}>
                <If when={page.managing()}>
                  <HistoryManageBar page={page} size='lg' paddingHorizontal={space('md')} />
                </If>
                <LibraryStatus
                  store={props.store}
                  kind={page.category()}
                  emptyRef={(ref) => page.register('empty', ref)}
                  frame={{
                    class: 'flex-row items-center rounded-xl bg-surface-subtle',
                    style: {
                      gap: space('md'),
                      paddingVertical: space('sm'),
                      paddingHorizontal: space('md'),
                    },
                  }}
                  cover={{ ...businessCover.tvPoster, borderRadius: radius('xl') }}
                  hasItems={() => page.entries().length > 0}
                  filtered={page.filtered()}
                />
              </View>
            )
            : undefined}
          keyExtractor={(entry) => `${page.category()}:${page.identity(entry)}`}
          estimatedItemSize={128 * fontScale()}
          class='flex-1 min-h-0'
          contentStyle={{
            paddingTop: space('xs'),
            paddingBottom: tvSpace('page'),
            columnGap: tvSpace('heading'),
          }}
        >
          {(entry) => (
            <View style={{ paddingBottom: tvSpace('heading') }}>
              <TvHistoryRow
                page={page}
                entry={entry()}
                managing={page.managing()}
                checked={page.selected().has(page.identity(entry()))}
                disabled={!page.available()}
              />
            </View>
          )}
        </List>
      </PageFrame>
      <Sheet
        open={page.statisticsOpen()}
        accessibilityLabel={t('history.stats.title')}
        onOpenChange={({ open }) => {
          if (!open) page.closeStatistics();
        }}
        onOpen={() => statisticsClose?.focus()}
        onClose={page.closeStatistics}
      >
        <SheetContent testID='history-statistics-sheet' side='right' showCloseButton={false}>
          <RemoteFocusScope />
          <Scroll class='flex-1 min-h-0' contentStyle={{ padding: tvSpace('page') }}>
            <WatchStatisticsPanel
              store={props.store}
              focus={page.focus}
              open={page.statisticsOpen()}
              onClose={page.closeStatistics}
              closeRef={(ref) => {
                statisticsClose = ref;
              }}
              actionSize='lg'
              gap={tvSpace('heading')}
              chart={{ height: 88, barHeight: 64 }}
            />
          </Scroll>
        </SheetContent>
      </Sheet>
      <HistoryConfirmation page={page} />
    </>
  );
}

/** The remote-sized row: in management, the row's actions follow its record inside the lane. */
function TvHistoryRow(props: {
  page: HistoryPageState;
  entry: LibraryItem;
  managing?: boolean;
  checked?: boolean;
  disabled?: boolean;
}) {
  const row = createHistoryRow({
    entry: () => props.entry,
    managing: () => props.managing,
    register: props.page.registerDetail,
    controlRef: props.page.registerRow,
  });
  return (
    <ResultCard
      buttonRef={row.cardRef}
      testID={historyItemTestID(props.entry)}
      label={historyLabel(
        props.entry,
        props.page.providerOptions().length > 1
          ? props.page.providerName(props.entry)
          : undefined,
      )}
      selected={!!props.managing && !!props.checked}
      surface='card'
      detailHint='chevron'
      onPress={props.managing || !props.page.sourceAvailable(props.entry)
        ? undefined
        : () => void props.page.openDetail(props.entry)}
    >
      <If when={props.managing}>
        <Checkbox
          class={tvFocusClass('row')}
          testID={historyItemTestID(props.entry, 'history-select')}
          checked={props.checked ?? false}
          disabled={props.disabled}
          onChange={(event) => props.page.select(props.page.identity(props.entry), event.checked)}
          accessibilityLabel={dramaTitle(props.entry.drama.title)}
          ref={(ref) => row.selectRef.set(ref.node)}
        />
      </If>
      <View testID={historyItemTestID(props.entry, 'history-cover')} style={businessCover.tvPoster}>
        <Cover
          src={props.entry.drama.cover_fallback || props.entry.drama.cover}
          title={dramaTitle(props.entry.drama.title)}
          compactPlaceholder
          class='w-full h-full'
        />
      </View>
      <View class='flex-1 min-w-0 justify-center' style={{ gap: space('xs') }}>
        <HistoryRowSummary
          entry={props.entry}
          progress={row.progress}
          provider={props.page.providerOptions().length > 1
            ? props.page.providerName(props.entry)
            : undefined}
          titleRole='title'
          titleLines={2}
        />
        <If when={!props.page.sourceAvailable(props.entry)}>
          <ProviderNotice
            name={props.page.providerName(props.entry)}
            message={t('library.providerDisabledNotice')}
            retry={props.page.openSourceSettings}
            retryLabel={t('library.sourceSettings')}
            testID={historyItemTestID(props.entry, 'history-provider-settings')}
            retryTestID={historyItemTestID(props.entry, 'history-provider-settings-action')}
          />
        </If>
      </View>
      <If when={props.managing}>
        <HistoryRowActions
          entry={props.entry}
          progress={row.progress}
          orientation='vertical'
          disabled={props.disabled}
          open={() => void props.page.openDetail(props.entry)}
          remove={() => props.page.remove(props.entry)}
          detailRef={row.detailRef}
          removeRef={row.removeRef}
        />
      </If>
    </ResultCard>
  );
}
