import { Icon } from 'nsh-icon';
import type { InputRef } from 'nsh-ui';
import { Avatar, Badge, Button, Card, CardContent, Checkbox, Select, Switch } from 'nsh-ui';
import { List, Play, Search, User } from 'nsh-icon-lucide';
import { type JSX, signal, View } from 'nsh';
import { CardControl, CardControls, type ProductTarget, StoryFeature, UiText } from '../src';
import * as Desktop from '../src/desktop';
import * as TV from '../src/tv';

function Row(props: { children?: JSX.Element }) {
  return <View class='flex-row flex-wrap items-center gap-3'>{props.children}</View>;
}
function Block(props: { title: string; children?: JSX.Element }) {
  return (
    <View class='gap-4'>
      <UiText role='title'>{props.title}</UiText>
      {props.children}
    </View>
  );
}

export function GallerySearchRecipe(props: { target?: ProductTarget }) {
  return (
    <If when={props.target === 'tv'} else={<DesktopGallerySearchRecipe />}>
      <TvGallerySearchRecipe />
    </If>
  );
}

export function GalleryBusinessRecipes(props: { target?: ProductTarget }) {
  return (
    <If when={props.target === 'tv'} else={<DesktopGalleryBusinessRecipes />}>
      <TvGalleryBusinessRecipes />
    </If>
  );
}

export function GalleryCinemaRecipe(props: { target?: ProductTarget }) {
  return (
    <If when={props.target === 'tv'} else={<DesktopGalleryCinemaRecipe />}>
      <TvGalleryCinemaRecipe />
    </If>
  );
}

/** The existing app's autocomplete controls, isolated from its search transport. */
function DesktopGallerySearchRecipe() {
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
    <Block title='搜索建议组合'>
      <Row>
        <Desktop.SearchInput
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
          variant='outline'
          onPress={() => shown.set(!shown())}
          testID='gallery-show-suggestions'
          accessibilityLabel='显示建议'
        >
          {'显示建议'}
        </Button>
      </Row>
      <If when={shown()}>
        <Desktop.SearchPicker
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
          <Desktop.SearchSuggestionRow
            label='春山不负'
            meta='短剧 · 演示条目'
            icon={Search}
            testID='gallery-suggestion-drama'
            rowRef={() => {}}
            onFocus={() => {}}
            onBlur={() => {}}
            onPress={() => choose('春山不负')}
          />
          <Desktop.SearchSuggestionRow
            label='示例演员'
            meta='演员 · 演示条目'
            icon={User}
            testID='gallery-suggestion-actor'
            rowRef={() => {}}
            onFocus={() => {}}
            onBlur={() => {}}
            onPress={() => choose('示例演员')}
          />
        </Desktop.SearchPicker>
      </If>
      <If when={!!result()}>
        <UiText>{result()}</UiText>
      </If>
    </Block>
  );
}

/** Planned recipes are local examples, never claims about available source data. */
function DesktopGalleryBusinessRecipes() {
  const date = signal('今天');
  const season = signal<string | null>('1');
  const genre = signal('');
  const sort = signal('');
  const reminder = signal(false);
  const selected = signal<string[]>([]);
  const records = signal(['春山不负', '重返 1998']);
  const current = signal('');
  return (
    <View class='gap-6'>
      <UiText role='section'>后续组合规划</UiText>
      <UiText role='meta'>以下为静态示例数据；日期、分季、提醒与统计需真实能力支持后接入。</UiText>
      <Block title='日期条与分季选择'>
        <Row>
          <Each of={['昨天', '今天', '明天']}>
            {(label) => (
              <Button
                variant='outline'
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
          testID='gallery-season'
          accessibilityLabel='分季'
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
      <Block title='多维筛选'>
        <Desktop.FilterChoices
          label='题材'
          testID='gallery-filter-genre'
          value={genre()}
          active
          items={[
            { value: '', title: '全部' },
            { value: 'city', title: '都市' },
            { value: 'period', title: '古装' },
          ]}
          onChange={(value) => genre.set(value)}
        />
        <Desktop.FilterChoices
          variant='select'
          label='排序'
          testID='gallery-filter-sort'
          value={sort()}
          active
          items={[
            { value: '', title: '综合排序' },
            { value: 'new', title: '最新更新' },
          ]}
          onChange={(value) => sort.set(value)}
        />
      </Block>
      <Block title='榜位与演员行'>
        <Desktop.ResultRow
          title='春山不负'
          description='示例榜位'
          leading={<UiText role='numeric'>01</UiText>}
          action={{ label: '查看详情', onPress: () => current.set('春山不负') }}
        />
        <Desktop.ResultRow
          title='示例演员'
          description='演员资料行示例'
          leading={<Avatar name='林' />}
          action={{ label: '查看作品', onPress: () => current.set('示例演员作品') }}
        />
      </Block>
      <Block title='只读快照、提醒状态与独立统计'>
        <Card>
          <CardContent>
            <UiText role='title'>春山不负</UiText>
            <UiText>共 80 集 · 已完结</UiText>
            <Badge variant='secondary'>{'只读快照'}</Badge>
          </CardContent>
        </Card>
        <Row>
          <Switch
            checked={reminder()}
            onChange={({ checked }) => reminder.set(checked)}
            accessibilityLabel='示例提醒'
          >
            {'示例提醒'}
          </Switch>
          <Badge variant={reminder() ? 'default' : 'secondary'}>
            {reminder() ? '示例已预约' : '示例未预约'}
          </Badge>
        </Row>
        <Row>
          <UiText>示例条目</UiText>
          <UiText role='numeric'>12</UiText>
          <UiText tone='muted'>已选择</UiText>
          <UiText role='numeric'>{String(selected().length)}</UiText>
        </Row>
      </Block>
      <Block title='记录管理与集合焦点'>
        <Each of={records()} key={(item) => item}>
          {(item) => (
            <Checkbox
              checked={selected().includes(item())}
              onChange={({ checked }) =>
                selected.set(
                  checked
                    ? [...selected(), item()]
                    : selected().filter((value) => value !== item()),
                )}
              accessibilityLabel={item()}
            >
              {item()}
            </Checkbox>
          )}
        </Each>
        <Row>
          <Button
            variant='outline'
            disabled={!selected().length}
            onPress={() => {
              records.set(records().filter((item) => !selected().includes(item)));
              selected.set([]);
            }}
            accessibilityLabel='移除所选示例'
          >
            {'移除所选示例'}
          </Button>
          <Button
            variant='ghost'
            onPress={() => records.set(['春山不负', '重返 1998'])}
            accessibilityLabel='恢复示例'
          >
            {'恢复示例'}
          </Button>
        </Row>
        <CardControls label='示例集合' class='gap-3'>
          <Each of={['春山不负', '重返 1998', '第三个示例']}>
            {(label) => (
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant='outline'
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
      <Block title='内容焦点与结果组合'>
        <StoryFeature
          title='春山不负'
          meta='共 80 集 · 演示信息'
          description='安安静静，看完一个好故事。'
        >
          <Row>
            <Button
              variant='default'
              onPress={() => current.set('开始观看春山不负')}
              accessibilityLabel='开始观看'
            >
              <Icon icon={Play} />
              {'开始观看'}
            </Button>
            <Desktop.CinemaButton
              label='选集与详情'
              icon={List}
              onPress={() => current.set('查看春山不负详情')}
              testID='gallery-feature-details'
            />
          </Row>
        </StoryFeature>
        <Desktop.ResultCard
          label='春山不负'
          selected={false}
          onPress={() => current.set('查看春山不负详情')}
          testID='gallery-result-card'
          buttonRef={() => {}}
        >
          <Avatar name='春' />
          <View class='flex-1 gap-2'>
            <UiText role='title'>春山不负</UiText>
            <UiText role='meta'>共 80 集 · 演示结果</UiText>
          </View>
        </Desktop.ResultCard>
      </Block>
    </View>
  );
}

function DesktopGalleryCinemaRecipe() {
  const paused = signal(true);
  return (
    <View class='relative bg-cinema rounded-(--radius) overflow-hidden' style={{ height: 180 }}>
      <View class='p-4'>
        <Desktop.CinemaText>
          {paused() ? '已暂停 · 示例画面' : '播放中 · 示例画面'}
        </Desktop.CinemaText>
      </View>
      <Desktop.CinemaStageAction
        label='切换播放状态'
        showPlay={paused()}
        onPress={() => paused.set(!paused())}
      />
    </View>
  );
}

/** The existing app's autocomplete controls, isolated from its search transport. */
function TvGallerySearchRecipe() {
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
    <Block title='搜索建议组合'>
      <Row>
        <TV.SearchInput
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
          variant='outline'
          onPress={() => shown.set(!shown())}
          testID='gallery-show-suggestions'
          accessibilityLabel='显示建议'
        >
          {'显示建议'}
        </Button>
      </Row>
      <If when={shown()}>
        <TV.SearchPicker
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
          <TV.SearchSuggestionRow
            label='春山不负'
            meta='短剧 · 演示条目'
            icon={Search}
            testID='gallery-suggestion-drama'
            rowRef={() => {}}
            onFocus={() => {}}
            onBlur={() => {}}
            onPress={() => choose('春山不负')}
          />
          <TV.SearchSuggestionRow
            label='示例演员'
            meta='演员 · 演示条目'
            icon={User}
            testID='gallery-suggestion-actor'
            rowRef={() => {}}
            onFocus={() => {}}
            onBlur={() => {}}
            onPress={() => choose('示例演员')}
          />
        </TV.SearchPicker>
      </If>
      <If when={!!result()}>
        <UiText>{result()}</UiText>
      </If>
    </Block>
  );
}

/** Planned recipes are local examples, never claims about available source data. */
function TvGalleryBusinessRecipes() {
  const date = signal('今天');
  const season = signal<string | null>('1');
  const genre = signal('');
  const sort = signal('');
  const reminder = signal(false);
  const selected = signal<string[]>([]);
  const records = signal(['春山不负', '重返 1998']);
  const current = signal('');
  return (
    <View class='gap-6'>
      <UiText role='section'>后续组合规划</UiText>
      <UiText role='meta'>以下为静态示例数据；日期、分季、提醒与统计需真实能力支持后接入。</UiText>
      <Block title='日期条与分季选择'>
        <Row>
          <Each of={['昨天', '今天', '明天']}>
            {(label) => (
              <Button
                variant='outline'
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
          testID='gallery-season'
          accessibilityLabel='分季'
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
      <Block title='多维筛选'>
        <TV.FilterChoices
          label='题材'
          testID='gallery-filter-genre'
          value={genre()}
          active
          items={[
            { value: '', title: '全部' },
            { value: 'city', title: '都市' },
            { value: 'period', title: '古装' },
          ]}
          onChange={(value) => genre.set(value)}
        />
        <TV.FilterChoices
          variant='select'
          label='排序'
          testID='gallery-filter-sort'
          value={sort()}
          active
          items={[
            { value: '', title: '综合排序' },
            { value: 'new', title: '最新更新' },
          ]}
          onChange={(value) => sort.set(value)}
        />
      </Block>
      <Block title='榜位与演员行'>
        <TV.ResultRow
          title='春山不负'
          description='示例榜位'
          leading={<UiText role='numeric'>01</UiText>}
          action={{ label: '查看详情', onPress: () => current.set('春山不负') }}
        />
        <TV.ResultRow
          title='示例演员'
          description='演员资料行示例'
          leading={<Avatar name='林' />}
          action={{ label: '查看作品', onPress: () => current.set('示例演员作品') }}
        />
      </Block>
      <Block title='只读快照、提醒状态与独立统计'>
        <Card>
          <CardContent>
            <UiText role='title'>春山不负</UiText>
            <UiText>共 80 集 · 已完结</UiText>
            <Badge variant='secondary'>{'只读快照'}</Badge>
          </CardContent>
        </Card>
        <Row>
          <Switch
            checked={reminder()}
            onChange={({ checked }) => reminder.set(checked)}
            accessibilityLabel='示例提醒'
          >
            {'示例提醒'}
          </Switch>
          <Badge variant={reminder() ? 'default' : 'secondary'}>
            {reminder() ? '示例已预约' : '示例未预约'}
          </Badge>
        </Row>
        <Row>
          <UiText>示例条目</UiText>
          <UiText role='numeric'>12</UiText>
          <UiText tone='muted'>已选择</UiText>
          <UiText role='numeric'>{String(selected().length)}</UiText>
        </Row>
      </Block>
      <Block title='记录管理与集合焦点'>
        <Each of={records()} key={(item) => item}>
          {(item) => (
            <Checkbox
              checked={selected().includes(item())}
              onChange={({ checked }) =>
                selected.set(
                  checked
                    ? [...selected(), item()]
                    : selected().filter((value) => value !== item()),
                )}
              accessibilityLabel={item()}
            >
              {item()}
            </Checkbox>
          )}
        </Each>
        <Row>
          <Button
            variant='outline'
            disabled={!selected().length}
            onPress={() => {
              records.set(records().filter((item) => !selected().includes(item)));
              selected.set([]);
            }}
            accessibilityLabel='移除所选示例'
          >
            {'移除所选示例'}
          </Button>
          <Button
            variant='ghost'
            onPress={() => records.set(['春山不负', '重返 1998'])}
            accessibilityLabel='恢复示例'
          >
            {'恢复示例'}
          </Button>
        </Row>
        <CardControls label='示例集合' class='gap-3'>
          <Each of={['春山不负', '重返 1998', '第三个示例']}>
            {(label) => (
              <CardControl
                enabled={() => true}
                render={(control) => (
                  <Button
                    variant='outline'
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
      <Block title='内容焦点与结果组合'>
        <StoryFeature
          title='春山不负'
          meta='共 80 集 · 演示信息'
          description='安安静静，看完一个好故事。'
        >
          <Row>
            <Button
              variant='default'
              onPress={() => current.set('开始观看春山不负')}
              accessibilityLabel='开始观看'
            >
              <Icon icon={Play} />
              {'开始观看'}
            </Button>
            <TV.CinemaButton
              label='选集与详情'
              icon={List}
              onPress={() => current.set('查看春山不负详情')}
              testID='gallery-feature-details'
            />
          </Row>
        </StoryFeature>
        <TV.ResultCard
          label='春山不负'
          selected={false}
          onPress={() => current.set('查看春山不负详情')}
          testID='gallery-result-card'
          buttonRef={() => {}}
        >
          <Avatar name='春' />
          <View class='flex-1 gap-2'>
            <UiText role='title'>春山不负</UiText>
            <UiText role='meta'>共 80 集 · 演示结果</UiText>
          </View>
        </TV.ResultCard>
      </Block>
    </View>
  );
}

function TvGalleryCinemaRecipe() {
  const paused = signal(true);
  return (
    <View class='relative bg-cinema rounded-(--radius) overflow-hidden' style={{ height: 180 }}>
      <View class='p-4'>
        <TV.CinemaText>{paused() ? '已暂停 · 示例画面' : '播放中 · 示例画面'}</TV.CinemaText>
      </View>
      <TV.CinemaStageAction
        label='切换播放状态'
        showPlay={paused()}
        onPress={() => paused.set(!paused())}
      />
    </View>
  );
}
