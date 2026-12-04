import { Icon } from 'nsh-icon';
import { CardControl, type InputRef } from '../src';
import { Avatar, Badge, Card, CardContent, Checkbox, Select, Switch } from 'nsh-longbridge';
import { List, Play, Search, User } from 'nsh-icon-lucide';
import { View, signal, type JSX } from 'nsh';
import {
  UiText,
  Button,
  ResultRow,
  SearchInput,
  SearchPicker,
  SearchSuggestionRow,
  FilterChoices,
  DownloadProgress,
  StoryFeature,
  ResultCard,
  CinemaStageAction,
  CinemaText,
  CinemaButton,
  CardControls,
  ActionBar,
  Pagination,
  BackButton,
} from '../src/index';

function Row(props: { children?: JSX.Element }) {
  return <View class="flex-row flex-wrap items-center gap-3">{props.children}</View>;
}
function Block(props: { title: string; children?: JSX.Element }) {
  return (
    <View class="gap-4">
      <UiText role="title">{props.title}</UiText>
      {props.children}
    </View>
  );
}

/** The existing app's autocomplete controls, isolated from its search transport. */
export function GallerySearchRecipe() {
  const query = signal('');
  const shown = signal(false);
  const result = signal('');
  let input: InputRef | undefined;
  const choose = (value: string) => {
    query.set(value);
    result.set(`已选择：${value}`);
    shown.set(false);
    input?.focus();
  };
  return (
    <Block title="搜索建议组合">
      <Row>
        <SearchInput
          value={query()}
          onChange={(value) => query.set(value)}
          onSubmit={() => {
            result.set(query().trim() ? `搜索：${query().trim()}` : '请输入搜索内容');
            shown.set(false);
          }}
          inputRef={(ref) => (input = ref)}
          expanded={shown()}
        />
        <Button
          variant="outline"

          onPress={() => shown.set(!shown())}
          testID="gallery-show-suggestions"
          accessibilityLabel="显示建议"
        >
          {'显示建议'}
        </Button>
      </Row>
      <If when={shown()}>
        <SearchPicker
          anchor={input?.node}
          width={560}
          onDismiss={() => shown.set(false)}
          onCancel={() => {
            shown.set(false);
            input?.focus();
          }}
          onNavigate={() => {}}
          onInput={() => input?.focus()}
        >
          <SearchSuggestionRow
            label="春山不负"
            meta="短剧 · 演示条目"
            icon={Search}
            testID="gallery-suggestion-drama"
            rowRef={() => {}}
            onFocus={() => {}}
            onBlur={() => {}}
            onPress={() => choose('春山不负')}
          />
          <SearchSuggestionRow
            label="示例演员"
            meta="演员 · 演示条目"
            icon={User}
            testID="gallery-suggestion-actor"
            rowRef={() => {}}
            onFocus={() => {}}
            onBlur={() => {}}
            onPress={() => choose('示例演员')}
          />
        </SearchPicker>
      </If>
      <If when={!!result()}>
        <UiText>{result()}</UiText>
      </If>
    </Block>
  );
}

/** Navigation recipes use commands and readable position, without a second router. */
export function GalleryNavigationRecipes() {
  const active = signal('首页');
  const depth = signal(2);
  const page = signal(1);
  const compactPage = signal(3);
  const single = signal(false);
  const batch = signal(1);
  return (
    <View class="gap-6">
      <Block title="主导航、返回与位置路径">
        <ActionBar label="示例主导航">
          <Each of={['首页', '分类', '观看记录']}>
            {(label) => (
              <Button
                variant="ghost"
                selected={active() === label()}
                onPress={() => active.set(label())}
                accessibilityLabel={label()}
              >
                {label()}
              </Button>
            )}
          </Each>
        </ActionBar>
        <Row>
          <BackButton
            label="返回分类"
            disabled={depth() === 0}
            onPress={() => depth.set(Math.max(0, depth() - 1))}
            testID="gallery-back"
          />
          <Button variant="ghost" onPress={() => depth.set(0)} accessibilityLabel="首页">
            {'首页'}
          </Button>
          <UiText tone="muted">/</UiText>
          <Button variant="ghost" onPress={() => depth.set(1)} accessibilityLabel="分类">
            {'分类'}
          </Button>
          <If when={depth() > 1}>
            <UiText tone="muted">/</UiText>
            <UiText>春山不负</UiText>
          </If>
        </Row>
        <BackButton
          label="返回详情"
          tone="cinema"
          onPress={() => undefined}
          testID="gallery-back-cinema"
        />
        <UiText role="meta">{`当前位置：${depth() === 0 ? '首页' : depth() === 1 ? '分类' : '春山不负'}`}</UiText>
      </Block>
      <Block title="已知页数">
        <Pagination
          page={page()}
          totalPages={single() ? 1 : 21}
          visiblePages={7}
          onChange={({ page: next }) => page.set(next)}
          testID="gallery-pagination"
        />
        <Row>
          <Button
            variant="ghost"
            onPress={() => single.set(!single())}
            testID="gallery-pagination-single-toggle"
            accessibilityLabel={single() ? '恢复 21 页' : '切到单页'}
          >
            {single() ? '恢复 21 页' : '切到单页'}
          </Button>
        </Row>
        <UiText role="meta">{`第 ${single() ? 1 : page()} / ${single() ? 1 : 21} 页`}</UiText>
      </Block>
      <Block title="紧凑分页">
        <Pagination
          page={compactPage()}
          totalPages={12}
          compact
          onChange={({ page: next }) => compactPage.set(next)}
          testID="gallery-pagination-compact"
        >
          <UiText>{`第 ${compactPage()} / 12 页`}</UiText>
        </Pagination>
      </Block>
      <Block title="分页禁用">
        <Pagination
          page={3}
          totalPages={12}
          disabled
          onChange={() => {}}
          testID="gallery-pagination-disabled"
        />
      </Block>
      <Block title="未知总数">
        <UiText>{`已加载 ${batch() * 12} 条演示条目`}</UiText>
        <Button
          variant="outline"

          disabled={batch() === 3}
          onPress={() => batch.set(batch() + 1)}
          testID="gallery-load-more"
          accessibilityLabel={batch() === 3 ? '没有更多了' : '加载更多'}
        >
          {batch() === 3 ? '没有更多了' : '加载更多'}
        </Button>
      </Block>
    </View>
  );
}

/** Planned recipes are local examples, never claims about available source data. */
export function GalleryBusinessRecipes() {
  const date = signal('今天');
  const season = signal<string | null>('1');
  const genre = signal('');
  const sort = signal('');
  const reminder = signal(false);
  const selected = signal<string[]>([]);
  const records = signal(['春山不负', '重返 1998']);
  const current = signal('');
  return (
    <View class="gap-6">
      <UiText role="section">后续组合规划</UiText>
      <UiText role="meta">以下为静态示例数据；日期、分季、提醒与统计需真实能力支持后接入。</UiText>
      <Block title="日期条与分季选择">
        <Row>
          <Each of={['昨天', '今天', '明天']}>
            {(label) => (
              <Button
                variant="outline"

                selected={date() === label()}
                onPress={() => date.set(label())}
                accessibilityLabel={label()}
              >
                {label()}
              </Button>
            )}
          </Each>
        </Row>
        <Select
          value={season()}

          onChange={({ value }) => season.set(value)}
          testID="gallery-season"
          accessibilityLabel="分季"
          items={[
            { value: '1', label: '第一季' },
            { value: '2', label: '第二季' },
          ].map((option) => ({
            value: option.value,
            title: option.label,
            disabled: 'disabled' in option ? !!option.disabled : undefined,
          }))}
        />
      </Block>
      <Block title="多维筛选">
        <FilterChoices
          label="题材"
          testID="gallery-filter-genre"
          value={genre()}
          active
          items={[
            { value: '', title: '全部' },
            { value: 'city', title: '都市' },
            { value: 'period', title: '古装' },
          ]}
          onChange={(value) => genre.set(value)}
        />
        <FilterChoices
          variant="select"
          label="排序"
          testID="gallery-filter-sort"
          value={sort()}
          active
          items={[
            { value: '', title: '综合排序' },
            { value: 'new', title: '最新更新' },
          ]}
          onChange={(value) => sort.set(value)}
        />
      </Block>
      <Block title="榜位与演员行">
        <ResultRow
          title="春山不负"
          description="示例榜位"
          leading={<UiText role="numeric">01</UiText>}
          action={{ label: '查看详情', onPress: () => current.set('春山不负') }}
        />
        <ResultRow
          title="示例演员"
          description="演员资料行示例"
          leading={<Avatar name="林" />}
          action={{ label: '查看作品', onPress: () => current.set('示例演员作品') }}
        />
      </Block>
      <Block title="只读快照、提醒状态与独立统计">
        <Card>
          <CardContent>
            <UiText role="title">春山不负</UiText>
            <UiText>共 80 集 · 已完结</UiText>
            <Badge variant="secondary">{'只读快照'}</Badge>
          </CardContent>
        </Card>
        <Row>
          <Switch
            checked={reminder()}
            onChange={({ checked }) => reminder.set(checked)}
            accessibilityLabel="示例提醒"
          >
            {'示例提醒'}
          </Switch>
          <Badge variant={reminder() ? 'default' : 'secondary'}>
            {reminder() ? '示例已预约' : '示例未预约'}
          </Badge>
        </Row>
        <Row>
          <UiText>示例条目</UiText>
          <UiText role="numeric">12</UiText>
          <UiText tone="muted">已选择</UiText>
          <UiText role="numeric">{String(selected().length)}</UiText>
        </Row>
      </Block>
      <Block title="记录管理与集合焦点">
        <Each of={records()} key={(item) => item}>
          {(item) => (
            <Checkbox
              checked={selected().includes(item())}
              onChange={({ checked }) =>
                selected.set(
                  checked
                    ? [...selected(), item()]
                    : selected().filter((value) => value !== item()),
                )
              }
              accessibilityLabel={item()}
            >
              {item()}
            </Checkbox>
          )}
        </Each>
        <Row>
          <Button
            variant="outline"

            disabled={!selected().length}
            onPress={() => {
              records.set(records().filter((item) => !selected().includes(item)));
              selected.set([]);
            }}
            accessibilityLabel="移除所选示例"
          >
            {'移除所选示例'}
          </Button>
          <Button
            variant="ghost"
            onPress={() => records.set(['春山不负', '重返 1998'])}
            accessibilityLabel="恢复示例"
          >
            {'恢复示例'}
          </Button>
        </Row>
        <CardControls label="示例集合" class="gap-3">
          <Each of={['春山不负', '重返 1998', '第三个示例']}>
            {(label) => (
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant="outline"

                    selected={current() === label()}
                    onPress={() => current.set(label())}
                    testID={`gallery-collection-${label()}`}
                    accessibilityLabel={label()}
                    ref={(controlNode) => {
                      control.ref(controlNode);
                    }}
                    onFocus={() => {
                      control.onFocus();
                    }}
                    onBlur={() => {
                      control.onBlur();
                    }}
                  >
                    {label()}
                  </Button>
                )}
              />
            )}
          </Each>
        </CardControls>
        <If when={!!current()}>
          <UiText>{`已选择：${current()}`}</UiText>
        </If>
      </Block>
      <Block title="内容焦点与结果组合">
        <StoryFeature
          title="春山不负"
          meta="共 80 集 · 演示信息"
          description="安安静静，看完一个好故事。"
        >
          <Row>
            <Button
              variant="default"

              onPress={() => current.set('开始观看春山不负')}
              accessibilityLabel="开始观看"
            >
              <Icon icon={Play} />
              {'开始观看'}
            </Button>
            <CinemaButton
              label="选集与详情"
              icon={List}
              onPress={() => current.set('查看春山不负详情')}
              testID="gallery-feature-details"
            />
          </Row>
        </StoryFeature>
        <ResultCard
          label="春山不负"
          selected={false}
          onPress={() => current.set('查看春山不负详情')}
          testID="gallery-result-card"
          buttonRef={() => {}}
        >
          <Avatar name="春" />
          <View class="flex-1 gap-2">
            <UiText role="title">春山不负</UiText>
            <UiText role="meta">共 80 集 · 演示结果</UiText>
          </View>
        </ResultCard>
      </Block>
    </View>
  );
}

export function GalleryTransferRecipe() {
  return (
    <Block title="更新下载进度">
      <DownloadProgress received={12582912} total={33554432} />
      <DownloadProgress received={4194304} />
    </Block>
  );
}

export function GalleryCinemaRecipe() {
  const paused = signal(true);
  return (
    <View class="relative bg-cinema rounded-(--radius) overflow-hidden" style={{ height: 180 }}>
      <View class="p-4">
        <CinemaText>{paused() ? '已暂停 · 示例画面' : '播放中 · 示例画面'}</CinemaText>
      </View>
      <CinemaStageAction
        label="切换播放状态"
        showPlay={paused()}
        onPress={() => paused.set(!paused())}
      />
    </View>
  );
}
