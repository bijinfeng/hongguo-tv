import { t } from 'nsh/i18n';
import { Button, Checkbox, Tabs, TabsList, TabsTrigger } from 'nsh-ui';
import {
  Cover,
  Notice,
  ProviderFilter,
  ProviderNotice,
  radius,
  ResultCard,
  space,
  UiText,
} from '../../../ui/src/desktop';
import { List, View } from 'nsh';
import { LibrarySyncNotice } from './LibrarySyncNotice';
import { dramaTitle } from '../content-labels';
import { PageScroll } from './PageScroll';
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
 * Desktop history composition. The page scrolls, so the heading, the tabs, the statistics and the
 * rows travel together.
 */
export function History(props: { store: Store }) {
  const page = createHistoryPageState(props);
  return (
    <PageScroll
      testID='history-page'
      top={24}
      gap={space('md')}
      onScrollSettled={page.captureAnchor}
    >
      <View class='flex-row flex-wrap items-center justify-between' style={{ gap: space('md') }}>
        {/* The heading names the page, and the tab switches it: a fixed 观看记录 would mislabel the
            收藏 view, and would repeat the tab a second time. */}
        <UiText role='page'>{t(page.favorites() ? 'favorites.title' : 'history.title')}</UiText>
        <View class='flex-row flex-wrap' style={{ gap: space('xs') }}>
          <Button
            variant='outline'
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
            variant='outline'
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
      <Tabs
        value={page.category()}
        onChange={({ value }) => page.changeKind(value)}
        testID='library-tabs'
      >
        <TabsList accessibilityLabel={t('library.tabs.label')}>
          <Each of={libraryTabs()} key={(option) => option.value}>
            {(option) => (
              <TabsTrigger value={option().value} testID={`${'library-tabs'}-${option().value}`}>
                {option().title}
              </TabsTrigger>
            )}
          </Each>
        </TabsList>
      </Tabs>
      <ProviderFilter
        label={t('library.filter.label')}
        value={page.providerFilter()}
        items={page.providerOptions()}
        onChange={page.changeProvider}
        onNavigate={props.store.noteFocusIntent}
        onSource={(restore) => props.store.rememberSource(restore)}
        testID='history-provider'
      />
      <WatchStatisticsPanel
        store={props.store}
        focus={page.focus}
        open={page.statisticsOpen()}
        onClose={page.closeStatistics}
        actionSize='sm'
        gap={space('md')}
        chart={{ height: 88, barHeight: 64, maxBarWidth: space('3xl') }}
      />
      <LibrarySyncNotice
        store={props.store}
        active={page.present()}
        testID='history-library-sync'
      />
      <If when={page.managing()}>
        <HistoryManageBar page={page} size='sm' paddingHorizontal={space('md')} />
      </If>
      <If when={page.otherBusy()}>
        <Notice message={t('library.otherBusy')} />
      </If>
      <If when={page.operationMessage() || page.localError()}>
        <HistoryOperation page={page}>
          <If when={page.operationMessage()}>
            <Notice message={page.operationMessage()} />
          </If>
          <If when={page.localError()}>
            <Notice error message={page.localError()} />
          </If>
        </HistoryOperation>
      </If>
      <LibraryStatus
        store={props.store}
        kind={page.category()}
        emptyRef={(ref) => page.register('empty', ref)}
        frame={{
          class: 'flex-row items-center rounded-xl bg-surface-subtle',
          style: { gap: space('md'), paddingVertical: space('sm'), paddingHorizontal: space('md') },
        }}
        cover={{ ...businessCover.card, borderRadius: radius('xl') }}
        hasItems={() => page.entries().length > 0}
        filtered={page.filtered()}
      />
      {/* The page scrolls this list, so the page reports the resting position. Desktop rows span
          the page like the manage bar above them. */}
      <List
        ref={page.list}
        onLayout={page.onLayout}
        testID='history-list'
        viewport='parent'
        each={page.entries()}
        keyExtractor={(entry) => `${page.category()}:${page.identity(entry)}`}
        estimatedItemSize={116}
        class='w-full'
        contentStyle={{
          gap: space('sm'),
          paddingVertical: space('xs'),
          paddingHorizontal: undefined,
        }}
      >
        {(entry) => (
          <DesktopHistoryRow
            page={page}
            entry={entry()}
            managing={page.managing()}
            checked={page.selected().has(page.identity(entry()))}
            disabled={!page.available()}
          />
        )}
      </List>
      <HistoryConfirmation page={page} />
    </PageScroll>
  );
}

/** The pointer row: in management, the row's actions sit after its record, on the same line. */
function DesktopHistoryRow(props: {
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
      onPress={props.managing || !props.page.sourceAvailable(props.entry)
        ? undefined
        : () => void props.page.openDetail(props.entry)}
    >
      <If when={props.managing}>
        <Checkbox
          testID={historyItemTestID(props.entry, 'history-select')}
          checked={props.checked ?? false}
          disabled={props.disabled}
          onChange={(event) => props.page.select(props.page.identity(props.entry), event.checked)}
          accessibilityLabel={dramaTitle(props.entry.drama.title)}
          ref={(ref) => row.selectRef.set(ref.node)}
        />
      </If>
      <View style={businessCover.card}>
        <Cover
          src={props.entry.drama.cover_fallback || props.entry.drama.cover}
          title={dramaTitle(props.entry.drama.title)}
          class='w-full h-full'
          compactPlaceholder
        />
      </View>
      <View class='flex-1 min-w-0 justify-center' style={{ gap: space('xxs') }}>
        <HistoryRowSummary
          entry={props.entry}
          progress={row.progress}
          provider={props.page.providerOptions().length > 1
            ? props.page.providerName(props.entry)
            : undefined}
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
          size='sm'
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
