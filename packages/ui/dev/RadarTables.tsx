import { Button } from 'nsh-longbridge';
import { View, batch, signal } from 'nsh';
import { UiText } from '../src/display';
import { type ProductTarget } from '../src/foundation';
import {
  RadarTable,
  type RadarTableColumn,
  type RadarTableRef,
  type RadarTableRow,
} from '../src/radar-table';

const first = '9007199254740992';
const second = '9007199254740993';
const later = '129';
const columns: RadarTableColumn[] = [
  { key: 'rank', title: '榜位', numeric: true },
  { key: 'title', title: '短剧' },
  { key: 'type', title: '类型' },
  { key: 'hot', title: '热度', numeric: true },
  { key: 'd_hot', title: '热度变化', numeric: true },
  { key: 'd_fav', title: '收藏变化', numeric: true },
  { key: 'd7_hot', title: '七次采样变化', numeric: true },
  { key: 'status', title: '状态' },
];
const rows: RadarTableRow[] = [
  {
    id: first,
    title: '春日来信',
    cells: {
      rank: '1',
      type: '真人',
      hot: '9223372036854775807',
      d_hot: '-9223372036854775808',
      d_fav: '0',
      d7_hot: '—',
      status: '合成样例',
    },
  },
  {
    id: second,
    title: '重逢以后，那封跨越漫长岁月的来信终于送到了你的手中',
    cells: { rank: '—', type: '未知', hot: '—', d_hot: '0', d_fav: '-3', status: '合成样例' },
  },
  ...Array.from({ length: 30 }, (_, index) => ({
    id: String(100 + index),
    title: `合成短剧 ${index + 1}`,
    cells: {
      rank: String(index + 3),
      type: '真人',
      hot: '0',
      d_hot: '—',
      d_fav: '-1',
      status: '合成样例',
    },
  })),
];

/** An external owner exercises presentation contracts without catalog, media or history services. */
export function RadarTables(_props: { target: ProductTarget }) {
  const selected = signal(first);
  const requested = signal('none');
  const source = signal('none');
  const presses = signal(0);
  const accepted = signal(true);
  const active = signal(true);
  const empty = signal(false);
  const wide = signal(true);
  const pending = signal('');
  let table: RadarTableRef | undefined;
  let intent = 0;
  const restore = (id: string) => {
    const owner = ++intent;
    table?.restore(id, () => owner === intent);
  };
  const reset = () => {
    batch(() => {
      selected.set(first);
      requested.set('none');
      presses.set(0);
      accepted.set(true);
      active.set(true);
      empty.set(false);
      wide.set(true);
      pending.set('');
    });
    restore(first);
  };
  return (
    <>
      <View class="flex-1 min-h-0 bg-background p-8 gap-3">
        <UiText role="section">只读表格基础组件验收</UiText>
        <View class="flex-row flex-wrap gap-3">
          <Button
            variant="outline"
            testID="radar-sample-reject"

            onPress={() => accepted.set(false)}
            accessibilityLabel="拒绝选择"
          >
            {'拒绝选择'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-accept"

            onPress={() => accepted.set(true)}
            accessibilityLabel="接受选择"
          >
            {'接受选择'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-external"

            onPress={() => selected.set(second)}
            accessibilityLabel="外部选择"
          >
            {'外部选择'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-reset"

            onPress={reset}
            accessibilityLabel="重置并聚焦首行"
          >
            {'重置并聚焦首行'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-columns"

            onPress={() => {
              intent++;
              wide.set(!wide());
            }}
            accessibilityLabel="切换列集"
          >
            {'切换列集'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-empty"

            onPress={() => {
              intent++;
              empty.set(!empty());
            }}
            accessibilityLabel="切换空表"
          >
            {'切换空表'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-pending"

            onPress={() => pending.set(pending() ? '' : selected())}
            accessibilityLabel="切换读取中"
          >
            {'切换读取中'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-active"

            onPress={() => {
              intent++;
              active.set(!active());
            }}
            accessibilityLabel="切换恢复许可"
          >
            {'切换恢复许可'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-first"

            onPress={() => restore(first)}
            accessibilityLabel="恢复首行"
          >
            {'恢复首行'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-second"

            onPress={() => restore(second)}
            accessibilityLabel="恢复第二行"
          >
            {'恢复第二行'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-later"

            onPress={() => restore(later)}
            accessibilityLabel="恢复后段行"
          >
            {'恢复后段行'}
          </Button>
          <Button
            variant="outline"
            testID="radar-sample-stale"

            onPress={() => {
              const owner = intent++;
              table?.restore(later, () => owner === intent);
            }}
            accessibilityLabel="模拟过期返回"
          >
            {'模拟过期返回'}
          </Button>
        </View>
        <UiText role="meta">{`selected:${selected()} · requested:${requested()} · presses:${presses()}`}</UiText>
        <UiText role="meta">{`source:${source()} · active:${active()} · columns:${wide() ? 'wide' : 'compact'} · rows:${empty() ? 0 : rows.length} · pending:${pending() || 'none'}`}</UiText>
        <If when={empty()}>
          <UiText>暂无条目</UiText>
        </If>
        <RadarTable
          collection={wide() ? 'wide' : 'compact'}
          columns={
            wide()
              ? columns
              : columns.filter((column) => ['title', 'd_hot', 'status'].includes(column.key))
          }
          rows={empty() ? [] : rows}
          selected={selected()}
          pending={pending()}
          active={active()}
          tableRef={(ref) => {
            table = ref;
          }}
          onOpen={({ id }) =>
            batch(() => {
              requested.set(id);
              presses.set(presses() + 1);
              if (accepted()) selected.set(id);
            })
          }
          onSource={({ id }) => source.set(id)}
          onNavigate={() => {
            intent++;
          }}
        />
      </View>
    </>
  );
}
