import { Button, DataTable, type DataTableRef } from 'nsh-longbridge';

import { List, View, Text, cleanup, effect, token, type ListRef, type ViewRef } from 'nsh';
import { controlMetrics, space, tvFocusClass, type ProductTarget } from './foundation';
import { UiText } from './display';
import { textLineHeight, textSize } from './typography';

export type RadarTableColumn = { key: string; title: string; numeric?: boolean };
export type RadarTableRow = { id: string; title: string; cells: Record<string, string> };
export type RadarTableRef = {
  restore: (id: string, owns: () => boolean) => void;
  /** Move the visible column window; the caller owns where the column controls live. */
  scrollColumns: (to: 'start' | 'end') => void;
};

/** Controlled comparison rows. The caller owns data, selection, pending reads and navigation. */
export interface RadarTableProps {
  target?: ProductTarget;
  columns: RadarTableColumn[];
  rows: RadarTableRow[];
  selected: string;
  pending: string;
  active: boolean;
  /** A new collection resets scroll; refreshing the same collection preserves it. */
  collection?: string;
  /**
   * The column the rows are ordered by. A collection change scrolls this column into view instead
   * of resetting to the left edge, so the sorted values are the ones the reader sees.
   */
  focusColumn?: string;
  /**
   * `header` renders the column controls above the table (previews and most callers).
   * `external` lets the page compose them in its own control band.
   */
  columnControls?: 'header' | 'external';
  tableRef: (ref: RadarTableRef) => void;
  onOpen: (event: { id: string }) => void;
  onSource: (event: { id: string }) => void;
  onNavigate: () => void;
}

/** Business identities, source recovery and column navigation around the unchanged official table. */
export function RadarTable(props: RadarTableProps) {
  if (props.target === 'tv') return <TvRadarTable {...props} />;
  let table: DataTableRef | undefined;
  let frame = 0;
  let pending: { id: string; owns: () => boolean } | undefined;
  let disposed = false;
  const source = (index: number) => {
    const row = props.rows[index];
    if (!row || !props.active) return;
    if (props.pending && props.pending !== row.id) props.onNavigate();
    props.onSource({ id: row.id });
  };
  const activate = (index: number) => {
    const row = props.rows[index];
    if (!row || !props.active) return;
    source(index);
    props.onOpen({ id: row.id });
  };
  const restore = () => {
    const owned = pending;
    if (!owned || disposed || !props.active || !owned.owns()) {
      pending = undefined;
      return;
    }
    const index = props.rows.findIndex((row) => row.id === owned.id);
    if (index < 0) {
      pending = undefined;
      return;
    }
    if (!table) {
      frame = requestAnimationFrame(restore);
      return;
    }
    pending = undefined;
    table.scrollToColumn('title', false);
    table.scrollToRow(index, false);
    table.select({ row: index });
    table.focus();
    source(index);
  };
  const scrollColumns = (to: 'start' | 'end') => {
    const column = to === 'start' ? props.columns[0] : props.columns.at(-1);
    if (column) table?.scrollToColumn(column.key, false);
  };
  props.tableRef({
    restore(id, owns) {
      cancelAnimationFrame(frame);
      pending = { id, owns };
      frame = requestAnimationFrame(restore);
    },
    scrollColumns,
  });
  effect(() => {
    const index = props.rows.findIndex((row) => row.id === props.selected);
    if (index >= 0) table?.select({ row: index });
  });
  cleanup(() => {
    disposed = true;
    cancelAnimationFrame(frame);
  });
  return (
    <View class="flex-1 min-h-0" style={{ gap: space('xs') }}>
      <If when={props.columnControls !== 'external'}>
        <View class="flex-row justify-end" style={{ gap: space('xs') }}>
          <Button
            variant="ghost"

            testID="radar-columns-prev"
            onPress={() => {
              props.onNavigate();
              scrollColumns('start');
            }}
            iconOnly={true}
            accessibilityLabel="前面的列"
            icon="chevron-left"
          ></Button>
          <Button
            variant="ghost"

            testID="radar-columns-next"
            onPress={() => {
              props.onNavigate();
              scrollColumns('end');
            }}
            iconOnly={true}
            accessibilityLabel="后面的列"
            icon="chevron-right"
          ></Button>
        </View>
      </If>
      <Each
        of={[props.collection ?? props.columns.map((column) => column.key).join(':')]}
        key={(key) => key}
      >
        {() => (
          <DataTable
            ref={(ref) => {
              table = ref;
              const index = props.rows.findIndex((row) => row.id === props.selected);
              if (index >= 0) ref.select({ row: index });
              ref.scrollToRow(0, false);
              if (props.focusColumn) ref.scrollToColumn(props.focusColumn, false);
            }}
            testID="radar-table"
            accessibilityLabel="榜单雷达"
            class="flex-1 min-h-0"
            columns={props.columns.map((column) => ({
              key: column.key,
              title: column.title,
              align: column.numeric ? 'end' : 'start',
              autoFit: true,
              fitPadding: token('table-cell-padding-x') * 2,
              minWidth: controlMetrics().height * 2,
              maxWidth: column.key === 'title' ? controlMetrics().height * 12 : undefined,
            }))}
            data={props.rows.map((row) =>
              Object.fromEntries(
                props.columns.map((column) => [
                  column.key,
                  column.key === 'title'
                    ? `${row.title}${props.pending === row.id ? ' · 正在读取详情…' : ''}`
                    : (row.cells[column.key] ?? '—'),
                ]),
              ),
            )}
            onSelectionChange={({ selection }) => {
              if (selection?.row != null) source(selection.row);
            }}
            onRowPress={({ row }) => activate(row)}
            onRowActivate={({ row }) => activate(row)}
            empty={<Text>暂无条目</Text>}
          />
        )}
      </Each>
    </View>
  );
}

const tvColumnWeights: Record<string, number> = {
  rank: 0.65,
  title: 2.5,
  type: 0.8,
  hot: 2.2,
  d_hot: 2.2,
  d_fav: 2.2,
  r_hot: 1.3,
  d7_hot: 2.2,
};

/** TV comparison rows are individual remote actions in a virtual list. */
function TvRadarTable(props: RadarTableProps) {
  const rows = new Map<string, ViewRef>();
  let list: ListRef | undefined;
  let waiting: { id: string; owns: () => boolean } | undefined;
  let frame = 0;
  const rowHeight = () => controlMetrics('md').height;
  const restoreVisible = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!waiting) return;
      if (!props.active || !waiting.owns() || !props.rows.some((row) => row.id === waiting?.id)) {
        waiting = undefined;
        return;
      }
      const row = rows.get(waiting.id);
      if (!row) return;
      waiting = undefined;
      row.focus();
    });
  };
  props.tableRef({
    restore(id, owns) {
      const index = props.rows.findIndex((row) => row.id === id);
      if (!props.active || !owns() || index < 0) return;
      waiting = { id, owns };
      list?.scrollToIndex({ index, animated: false, viewPosition: 0.5 });
      restoreVisible();
    },
    scrollColumns() {},
  });
  cleanup(() => cancelAnimationFrame(frame));

  const columns = (row?: () => RadarTableRow) => (
    <Each of={props.columns} key={(column) => column.key}>
      {(column) => (
        <View
          class="min-w-0 justify-center"
          style={{ flex: tvColumnWeights[column().key] ?? 1, paddingHorizontal: space('xs') }}
        >
          {row ? (
            <If
              when={column().numeric}
              else={
                <UiText role={column().key === 'title' ? 'body' : 'meta'} lines={1}>
                  {column().key === 'title'
                    ? props.pending === row().id
                      ? '正在读取详情…'
                      : row().title
                    : (row().cells[column().key] ?? '—')}
                </UiText>
              }
            >
              <Text
                class="tabular-nums text-foreground"
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={{
                  fontSize: textSize('numeric'),
                  lineHeight: textLineHeight('numeric'),
                  numberOfLines: 1,
                  textAlign: 'end',
                }}
              >
                {row().cells[column().key] ?? '—'}
              </Text>
            </If>
          ) : (
            <UiText
              testID={`radar-column-${column().key}`}
              role="meta"
              tone="default"
              weight="strong"
              align={column().numeric ? 'end' : 'start'}
              lines={1}
            >
              {column().title}
            </UiText>
          )}
        </View>
      )}
    </Each>
  );
  return (
    <View testID="radar-table" class="flex-1 min-h-0" accessibilityLabel="榜单雷达">
      <View
        class="flex-row items-center rounded-lg bg-muted"
        style={{ minHeight: rowHeight(), marginHorizontal: space('xs') }}
      >
        {columns()}
      </View>
      <Each of={[props.collection]} key={(collection) => collection}>
        {() => (
          <List
            testID="radar-rows"
            ref={(ref) => {
              list = ref;
            }}
            each={props.rows}
            keyExtractor={(row) => row.id}
            estimatedItemSize={rowHeight() + space('xs')}
            class="flex-1 min-h-0"
            contentStyle={{ padding: space('xs') }}
            onViewableItemsChange={() => {
              if (waiting) restoreVisible();
            }}
          >
            {(row, index) => {
              let ref: ViewRef | undefined;
              effect(() => {
                const id = row().id;
                if (ref) rows.set(id, ref);
                if (waiting?.id === id) restoreVisible();
                cleanup(() => {
                  if (rows.get(id) === ref) rows.delete(id);
                });
              });
              return (
                <View style={{ paddingBottom: space('xs') }}>
                  <Button
                    testID={`radar-entry-${row().id}`}
                    ref={(node) => {
                      ref = node;
                      rows.set(row().id, node);
                      if (waiting?.id === row().id) restoreVisible();
                    }}
                    variant="ghost"
                    class={`w-full p-0 ${index() % 2 ? 'bg-muted/40' : ''} ${tvFocusClass('row')}`}
                    style={{ minHeight: rowHeight() }}
                    selected={props.selected === row().id}
                    accessibilityLabel={row().title}
                    accessibilityHint="查看详情"
                    onFocus={() => {
                      if (!props.active) return;
                      if (props.pending && props.pending !== row().id) props.onNavigate();
                      props.onSource({ id: row().id });
                    }}
                    onBlur={() => {
                      if (props.pending === row().id) props.onNavigate();
                    }}
                    onPress={() => {
                      if (props.active) props.onOpen({ id: row().id });
                    }}
                  >
                    <View class="w-full flex-row items-center" style={{ minHeight: rowHeight() }}>
                      {columns(row)}
                    </View>
                  </Button>
                </View>
              );
            }}
          </List>
        )}
      </Each>
    </View>
  );
}
