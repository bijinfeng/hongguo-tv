import { Button, Checkbox } from 'nsh-longbridge';
import {
  ChoiceList,
  Cover,
  Notice,
  ProviderFilter,
  ProviderNotice,
  ResultCard,
  radius,
  space,
  tvFocusClass,
} from '@hongguo/ui';
import { List, View } from 'nsh';
import { LibrarySyncNotice } from '../LibrarySyncNotice';
import { PageFrame } from './PageFrame';
import { businessCover } from '../business-row';
import {
  HistoryConfirmation,
  HistoryManageBar,
  HistoryOperation,
  HistoryRowActions,
  HistoryRowSummary,
  LibraryStatus,
  WatchStatisticsPanel,
  createHistoryPageState,
  createHistoryRow,
  historyLabel,
  historyItemTestID,
  libraryTabs,
  type HistoryPageState,
  type LibraryItem,
} from '../pages/History';

import type { Store } from '../store';

/**
 * TV history composition. The tab row and the page's actions share one bar and the list is its
 * own scroll lane. The page keeps no heading: the tab row already says which group this is, and
 * the header bar lights 我的.
 */
export function History(props: { store: Store }) {
  const page = createHistoryPageState(props);
  return (
    <PageFrame testID="history-page" gap={space('md')}>
      <View
        class="flex-row flex-wrap items-center justify-between rounded-xl bg-surface-subtle"
        style={{
          paddingHorizontal: space('sm'),
          paddingVertical: space('xxs'),
          gap: space('xs'),
        }}
      >
        <ChoiceList
          target="tv"
          label="片库"
          testID="library-tabs"
          value={page.category()}
          items={libraryTabs}
          onChange={page.changeKind}
        />
        <View class="flex-row flex-wrap items-center justify-between" style={{ gap: space('md') }}>
          <View class="flex-row flex-wrap" style={{ gap: space('xs') }}>
            <Button
              class={tvFocusClass()}
              variant="outline"
              testID="history-statistics"
              ref={page.statisticsRef}
              onPress={page.toggleStatistics}
              accessibilityLabel={page.statisticsOpen() ? '收起统计' : '观看统计'}
            >
              {page.statisticsOpen() ? '收起统计' : '观看统计'}
            </Button>
            <Button
              class={tvFocusClass()}
              variant="outline"
              testID="history-manage"
              ref={(ref) => page.register('manage', ref)}
              disabled={!page.enabled() || (!page.managing() && !page.entries().length)}
              onPress={() => void page.toggleManaging()}
              accessibilityLabel={page.managing() ? '完成' : '管理'}
            >
              {page.managing() ? '完成' : '管理'}
            </Button>
          </View>
        </View>
      </View>
      <ProviderFilter
        label="来源"
        value={page.providerFilter()}
        items={page.providerOptions()}
        onChange={page.changeProvider}
        target="tv"
        onNavigate={props.store.noteFocusIntent}
        onSource={(restore) => props.store.rememberSource(restore)}
        testID="history-provider"
      />
      <WatchStatisticsPanel
        store={props.store}
        focus={page.focus}
        open={page.statisticsOpen()}
        onClose={page.closeStatistics}
        gap={space('none')}
        chart={{ height: 56, barHeight: 42 }}
      />
      <LibrarySyncNotice
        store={props.store}
        active={page.present()}
        testID="history-library-sync"
      />
      <If when={page.managing()}>
        <HistoryManageBar page={page} paddingHorizontal={space('sm')} />
      </If>
      <If when={page.otherBusy()}>
        <Notice message="另一栏目仍有未完成的管理操作，请切换栏目确认。" />
      </If>
      <If when={page.operationMessage() || page.localError()}>
        <HistoryOperation page={page}>
          <Notice
            message={page.localError() || page.operationMessage()}
            error={!!page.localError() || page.operation()?.status !== 'pending'}
          />
        </HistoryOperation>
      </If>
      <LibraryStatus
        store={props.store}
        kind={page.category()}
        emptyRef={(ref) => page.register('empty', ref)}
        frame={{
          class: 'flex-row items-center',
          style: { gap: space('md'), paddingVertical: space('sm') },
        }}
        cover={{ ...businessCover.poster, borderRadius: radius('xl') }}
        hasItems={() => page.entries().length > 0}
        filtered={page.filtered()}
      />
      {/* The lane scrolls itself, so it reports its own resting position. */}
      <List
        ref={page.list}
        onLayout={page.onLayout}
        onScroll={page.captureAnchor}
        testID="history-list"
        viewport="own"
        each={page.entries()}
        keyExtractor={(entry) => `${page.category()}:${page.identity(entry)}`}
        estimatedItemSize={page.managing() ? 210 : 154}
        class="flex-1"
        contentStyle={{
          gap: space('sm'),
          paddingVertical: space('xs'),
          // The inset reserves room for a focused card's ring inside its own scroller.
          paddingHorizontal: space('xs'),
        }}
      >
        {(entry) => (
          <TvHistoryRow
            page={page}
            entry={entry()}
            managing={page.managing()}
            checked={page.selected().has(page.identity(entry()))}
            disabled={!page.available()}
          />
        )}
      </List>
      <HistoryConfirmation page={page} />
    </PageFrame>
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
      label={historyLabel(props.entry)}
      selected={false}
      surface="card"
      onPress={
        props.managing || !props.page.sourceAvailable(props.entry)
          ? undefined
          : () => void props.page.openDetail(props.entry)
      }
    >
      <If when={props.managing}>
        <Checkbox
          testID={historyItemTestID(props.entry, 'history-select')}
          checked={props.checked ?? false}
          disabled={props.disabled}
          onChange={(event) => props.page.select(props.page.identity(props.entry), event.checked)}
          accessibilityLabel={props.entry.drama.title}
          ref={(ref) => row.selectRef.set(ref.node)}
        />
      </If>
      <View style={businessCover.poster}>
        <Cover
          src={props.entry.drama.cover_fallback || props.entry.drama.cover}
          title={props.entry.drama.title}
          class="w-full h-full"
        />
      </View>
      <View class="flex-1 min-w-0 justify-center" style={{ gap: space('xs') }}>
        <HistoryRowSummary
          entry={props.entry}
          progress={row.progress}
          provider={props.page.providerName(props.entry)}
          unavailable={!props.page.sourceAvailable(props.entry)}
        />
        <If when={!props.page.sourceAvailable(props.entry)}>
          <ProviderNotice
            name={props.page.providerName(props.entry)}
            message="来源已停用，记录仍保留。"
            retry={props.page.openSourceSettings}
            retryLabel="内容源设置"
            testID={historyItemTestID(props.entry, 'history-provider-settings')}
            retryTestID={historyItemTestID(props.entry, 'history-provider-settings-action')}
          />
        </If>
        <If when={props.managing}>
          <HistoryRowActions
            entry={props.entry}
            progress={row.progress}
            disabled={props.disabled}
            open={() => void props.page.openDetail(props.entry)}
            remove={() => props.page.remove(props.entry)}
            detailRef={row.detailRef}
            removeRef={row.removeRef}
          />
        </If>
      </View>
    </ResultCard>
  );
}
