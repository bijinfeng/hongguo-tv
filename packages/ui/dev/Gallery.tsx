import { Icon } from 'nsh-icon';
import {
  Toaster,
  toast,
  Input,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
  Popover,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Tooltip,
  Avatar,
  Badge,
  Card,
  CardContent,
  Separator,
  Skeleton,
  Spinner,
  Checkbox,
  Field,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSet,
  RadioGroup,
  RadioGroupItem,
  Select,
  Slider,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
} from 'nsh-longbridge';
import { RemoteSlider, ContentSkeleton } from '../src';
import { MediaProgress } from '../src';
import {
  Check,
  CircleAlert,
  History,
  Maximize,
  Pause,
  Play,
  Search,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'nsh-icon-lucide';
import {
  reduceMotion,
  Scroll,
  Text,
  View,
  signal,
  windowSize,
  pixelRatio,
  fontScale,
  safeArea,
  type JSX,
  type ViewRef,
  type ScrollRef,
} from 'nsh';
import {
  UiText,
  Button,
  ActionBar,
  ActionBarGroup,
  ActionBarSeparator,
  RemoteTextEntry,
  RemoteKeyboard,
  SearchField,
  ConfirmDialog,
  SidePanel,
  Accordion,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
  Disclosure,
  Link,
  Kbd,
  ThemeScope,
  InlineStatus,
  Notice,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  SkeletonRegion,
  ResultRow,
  ExpandableText,
  RemovableChipGroup,
  SettingsRow,
  SettingsSection,
  PosterCard,
  ContinueCard,
  Cover,
  CinemaButton,
  CinemaSlider,
  CinemaSelect,
  CinemaText,
  EpisodePanel,
  space,
  type ProductTarget,
  type RemovableChip,
} from '../src/index';
import {
  GallerySearchRecipe,
  GalleryNavigationRecipes,
  GalleryBusinessRecipes,
  GalleryTransferRecipe,
  GalleryCinemaRecipe,
} from './GalleryExtras';

export const gallerySheets = [
  { id: 'foundation', label: '基础规范' },
  { id: 'controls', label: '按钮与操作' },
  { id: 'forms', label: '表单与选择' },
  { id: 'navigation', label: '导航与组织' },
  { id: 'layers', label: '弹层与反馈' },
  { id: 'content', label: '内容与列表' },
  { id: 'cinema', label: '播放器' },
  { id: 'feedback', label: '状态与进度' },
] as const;
export type GallerySheet = (typeof gallerySheets)[number]['id'];
export interface ComponentGalleryProps {
  target: ProductTarget;
  /** Initial sheet. Native tests switch using gallery-sheet-* controls. */
  sheet?: GallerySheet;
  /**
   * Renders every group at once instead of one at a time, so a visual pass captures the whole
   * gallery in one window without switching sheets; the group bar then scrolls to a group
   * (`reveal`) rather than swapping it. Behaviour tests keep the one-at-a-time default.
   */
  flat?: boolean;
}

const options = [
  { value: 'all', label: '全部' },
  { value: 'city', label: '都市' },
  { value: 'period', label: '古装' },
  { value: 'unavailable', label: '悬疑', disabled: true },
];
const initialChips: RemovableChip[] = [
  { id: 'city', label: '都市' },
  { id: 'finished', label: '已完结' },
];
const synopsis =
  '一场意外让她回到故事的起点。面对熟悉的选择，她决定重新出发，在平凡生活中找到属于自己的答案。旧日误会逐渐解开，新的相遇也在春山之间悄然发生。';

function Section(props: {
  title: string;
  children?: JSX.Element;
  /** Lets the flat gallery scroll a whole group into view by its first section. */
  viewRef?: (ref: ViewRef) => void;
  /** Stable anchor for the acceptance tests, which scroll a group in before pressing it. */
  sheet?: string;
}) {
  return (
    <View
      class="gap-4"
      ref={props.viewRef}
      testID={props.sheet ? `gallery-sheet-${props.sheet}` : undefined}
    >
      <UiText role="section">{props.title}</UiText>
      {props.children}
    </View>
  );
}

function clock(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes < 10 ? '0' : ''}${minutes}:${rest < 10 ? '0' : ''}${rest}`;
}

/** Isolated acceptance fixture. It composes the public package without business or host settings. */
export function ComponentGallery(props: ComponentGalleryProps) {
  const sheet = signal<GallerySheet>(props.sheet ?? 'foundation');
  /** In flat mode every group is mounted, so a group is a scroll anchor rather than a swap. */
  const shown = (id: GallerySheet) => props.flat || sheet() === id;
  /** Scrolls to a laid-out group in flat mode; a stack page may not exist yet, so it waits a turn. */
  const anchor = (id: GallerySheet) => {
    void Promise.resolve().then(() => {
      anchors.get(id)?.reveal({ vertical: 'start', animated: false });
    });
  };
  const anchors = new Map<GallerySheet, ViewRef>();
  const select = (id: GallerySheet) => {
    sheet.set(id);
    result.set('');
    if (props.flat) anchor(id);
    else scroll?.scrollTo({ y: 0, animated: false });
  };
  const query = signal('');
  const searchPending = signal(false);
  const title = signal('春山不负');
  const result = signal('');
  const checked = signal(false);
  const mixed = signal(true);
  const enabled = signal(true);
  const settingsSaveError = signal(true);
  const selectionDisabled = signal(false);
  const selectDisabled = signal(false);
  const disableNextSelectOpen = signal(false);
  const genre = signal<string | null>('all');
  const choice = signal('all');
  const tab = signal('all');
  const slider = signal(35);
  const sliderCommitted = signal(35);
  const sliderPreviews = signal(0);
  const sliderCommits = signal(0);
  const sliderCancels = signal(0);
  const sliderDisabled = signal(false);
  const accordion = signal<string[]>([]);
  const disclosure = signal(false);
  const chips = signal<RemovableChip[]>(initialChips);
  const dialog = signal(false);
  const confirm = signal(false);
  const pendingConfirm = signal(false);
  const confirmFailure = signal(false);
  const panel = signal(false);
  const confirmError = signal<string | undefined>(undefined);
  const playing = signal(false);
  const selectedAction = signal(true);
  const pendingAction = signal(false);
  const rate = signal('1');
  const position = signal(36);
  const volume = signal(60);
  const episode = signal(12);
  const episodePanel = signal(false);
  let dialogSource: ViewRef | undefined;
  let dialogAction: ViewRef | undefined;
  let confirmSource: ViewRef | undefined;
  let panelSource: ViewRef | undefined;
  let scroll: ScrollRef | undefined;
  let sliderReset: ViewRef | undefined;
  let toastId = 0;
  const unit = (desktop: number, _tv = desktop) => desktop;
  const submit = () => result.set(query().trim() ? `搜索：${query().trim()}` : '请输入短剧或演员');
  const notify = () => {
    toastId += 1;
    void toast('设置已保存', {
      id: String(toastId),
      testID: `gallery-toasts-${toastId}`,
      closeTestID: `gallery-toasts-${toastId}-close`,
      duration: Infinity,
      closeButton: true,
    });
  };
  return (
    <>
      <View
        testID="gallery-root"
        class="flex-1 bg-background"
        style={{ padding: unit(32, 48), gap: unit(24, 24) }}
      >
        <View class="gap-2">
          <UiText role="page">基础组件验收</UiText>
          <UiText role="meta">演示数据，不连接账号、播放器或设备设置。</UiText>
        </View>
        <ActionBar label="组件分组">
          <Each of={gallerySheets} key={(item) => item.id}>
            {(item) => (
              <Button
                selected={sheet() === item().id}
                variant="ghost"
                testID={`gallery-sheet-${item().id}`}
                onPress={() => select(item().id)}
                accessibilityLabel={item().label}
              >
                {item().label}
              </Button>
            )}
          </Each>
        </ActionBar>
        <Scroll ref={(ref) => (scroll = ref)} class="flex-1" testID="gallery-scroll">
          <View
            class="gap-8"
            style={{ padding: Math.max(8, unit(8, 8)), paddingBottom: unit(32, 48) }}
          >
            <If when={shown('foundation')}>
              <Section title="文字与表面" viewRef={(ref) => anchors.set('foundation', ref)}>
                <HostMetrics />
                <UiText role="page">春山不负</UiText>
                <UiText role="section">继续观看</UiText>
                <UiText role="title">第 12 集</UiText>
                <UiText role="content-title">春山不负</UiText>
                <UiText>安安静静，看完一个好故事。</UiText>
                <UiText role="meta">共 80 集 · 已完结</UiText>
                <UiText role="numeric">12:36 / 24:00</UiText>
                <View class="flex-row flex-wrap gap-4">
                  <Card>
                    <CardContent>
                      <UiText>内容表面</UiText>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent>
                      <UiText>次级状态</UiText>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent>
                      <UiText>边界分组</UiText>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent>
                      <UiText tone="cinema">影院内容</UiText>
                    </CardContent>
                  </Card>
                </View>
                <Separator />
                <View class="flex-row flex-wrap items-center gap-4">
                  <Badge variant="secondary">{'已完结'}</Badge>
                  <Badge variant={'default'}>
                    <Icon icon={Check} />
                    {'已选择'}
                  </Badge>
                  <Badge variant={'destructive'}>
                    <Icon icon={CircleAlert} />
                    {'加载失败'}
                  </Badge>
                  <Avatar name="游客" />
                  <Avatar name="林" size="lg" />
                  <Icon icon={Search} class="text-foreground" />
                  <Spinner accessibilityLabel="加载中" />
                </View>
              </Section>
              <Section title="控件档位">
                <View class="flex-row flex-wrap items-center" style={{ gap: space('lg') }}>
                  <Checkbox
                    size="sm"
                    checked={checked()}
                    onChange={({ checked: value }) => checked.set(value)}
                    accessibilityLabel="小号"
                  >
                    {'小号'}
                  </Checkbox>
                  <Checkbox
                    size="md"
                    checked={checked()}
                    onChange={({ checked: value }) => checked.set(value)}
                    accessibilityLabel="中号"
                  >
                    {'中号'}
                  </Checkbox>
                  <Checkbox
                    size="lg"
                    checked={checked()}
                    onChange={({ checked: value }) => checked.set(value)}
                    accessibilityLabel="大号"
                  >
                    {'大号'}
                  </Checkbox>
                  <Switch
                    size="sm"
                    checked={checked()}
                    onChange={({ checked: value }) => checked.set(value)}
                    accessibilityLabel="小号"
                  >
                    {'小号'}
                  </Switch>
                  <Switch
                    size="md"
                    checked={checked()}
                    onChange={({ checked: value }) => checked.set(value)}
                    accessibilityLabel="中号"
                  >
                    {'中号'}
                  </Switch>
                  <Switch
                    size="lg"
                    checked={checked()}
                    onChange={({ checked: value }) => checked.set(value)}
                    accessibilityLabel="大号"
                  >
                    {'大号'}
                  </Switch>
                </View>
                <Slider
                  value={volume()}
                  max={100}
                  onChange={({ value }) => {
                    if (typeof value === 'number') volume.set(value);
                  }}
                  accessibilityLabel="小号音量"
                />
                <Slider
                  value={volume()}
                  max={100}
                  onChange={({ value }) => {
                    if (typeof value === 'number') volume.set(value);
                  }}
                  accessibilityLabel="中号音量"
                />
                <Slider
                  value={volume()}
                  max={100}
                  onChange={({ value }) => {
                    if (typeof value === 'number') volume.set(value);
                  }}
                  accessibilityLabel="大号音量"
                />
              </Section>
            </If>
            <If when={shown('controls')}>
              <Section title="按钮状态" viewRef={(ref) => anchors.set('controls', ref)}>
                <View class="flex-row flex-wrap items-center gap-3">
                  <Button
                    variant="default"

                    onPress={() => result.set('已选择开始观看')}
                    accessibilityLabel="开始观看"
                  >
                    <Icon icon={Play} />
                    {'开始观看'}
                  </Button>
                  <Button
                    variant="outline"

                    onPress={() => result.set('已选择查看详情')}
                    accessibilityLabel="查看详情"
                  >
                    {'查看详情'}
                  </Button>
                  <Button
                    variant="ghost"
                    onPress={() => result.set('已取消')}
                    accessibilityLabel="取消"
                  >
                    {'取消'}
                  </Button>
                  <Button
                    variant="destructive"
                    onPress={() => confirm.set(true)}
                    accessibilityLabel="移除记录"
                  >
                    {'移除记录'}
                  </Button>
                  <Button
                    variant="outline"

                    onPress={() => result.set('已关闭')}
                    iconOnly={true}
                    accessibilityLabel="关闭"
                    icon="x"
                  ></Button>
                </View>
                <View class="flex-row flex-wrap items-center gap-3">
                  <Button variant="outline" selected onPress={() => {}} accessibilityLabel="已选择">
                    {'已选择'}
                  </Button>
                  <Button
                    variant="outline"

                    disabled
                    testID="gallery-disabled"
                    onPress={() => result.set('不应触发')}
                    accessibilityLabel="不可用"
                  >
                    {'不可用'}
                  </Button>
                  <Button
                    variant="outline"

                    loading
                    testID="gallery-pending"
                    onPress={() => result.set('不应触发')}
                    accessibilityLabel="保存"
                  >
                    {'保存'}
                  </Button>
                  <Button
                    variant="outline"

                    size="sm"
                    onPress={() => result.set('小按钮已触发')}
                    accessibilityLabel="小按钮"
                  >
                    {'小按钮'}
                  </Button>
                  <Button
                    variant="outline"

                    size="lg"
                    onPress={() => result.set('大按钮已触发')}
                    accessibilityLabel="大按钮"
                  >
                    {'大按钮'}
                  </Button>
                </View>
                <View class="flex-row flex-wrap items-center gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onPress={() => result.set('sm')}
                    accessibilityLabel="sm"
                  >
                    {'sm'}
                  </Button>
                  <Button
                    variant="outline"
                    onPress={() => result.set('md')}
                    accessibilityLabel="md"
                  >
                    {'md'}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    onPress={() => result.set('lg')}
                    accessibilityLabel="lg"
                  >
                    {'lg'}
                  </Button>
                </View>
                <View class="flex-row flex-wrap items-center gap-3">
                  <Button
                    variant="default"

                    selected={selectedAction()}
                    loading={pendingAction()}
                    disabled={pendingAction()}
                    testID="gallery-primary-selected"
                    onPress={() => selectedAction.set(!selectedAction())}
                    accessibilityLabel={selectedAction() ? '已选择观看' : '选择观看'}
                  >
                    <If when={selectedAction() ? Check : Play}>
                      <Icon icon={selectedAction() ? Check : Play!} />
                    </If>
                    {selectedAction() ? '已选择观看' : '选择观看'}
                  </Button>
                  <Button
                    variant="ghost"
                    testID="gallery-toggle-pending"
                    onPress={() => pendingAction.set(!pendingAction())}
                    accessibilityLabel="切换等待"
                  >
                    {'切换等待'}
                  </Button>
                  <Button
                    variant="destructive"
                    selected
                    onPress={() => {}}
                    accessibilityLabel="已选择移除"
                  >
                    {'已选择移除'}
                  </Button>
                </View>
                <ActionBar label="记录操作">
                  <ActionBarGroup label="选择">
                    <Button
                      variant="outline"

                      onPress={() => result.set('已选择全部')}
                      accessibilityLabel="选择全部"
                    >
                      {'选择全部'}
                    </Button>
                    <Button
                      variant="ghost"
                      onPress={() => result.set('已取消选择')}
                      accessibilityLabel="取消选择"
                    >
                      {'取消选择'}
                    </Button>
                  </ActionBarGroup>
                  <ActionBarSeparator />
                  <Button
                    variant="default"
                    onPress={() => result.set('已完成')}
                    accessibilityLabel="完成"
                  >
                    {'完成'}
                  </Button>
                </ActionBar>
              </Section>
            </If>
            <If when={shown('forms')}>
              <Section title="输入与搜索" viewRef={(ref) => anchors.set('forms', ref)}>
                <SearchField
                  activation={props.target === 'tv' ? 'confirm' : 'direct'}
                  label="搜索短剧、演员"
                  placeholder="短剧、演员"
                  value={query()}
                  onChange={({ value }) => query.set(value)}
                  onSubmit={submit}
                  onClear={() => query.set('')}
                  testID="gallery-query"
                  pending={searchPending()}
                />
                <Button
                  testID="gallery-query-pending"
                  variant="ghost"
                  onPress={() => searchPending.set(!searchPending())}
                  accessibilityLabel="切换搜索等待"
                >
                  {'切换搜索等待'}
                </Button>
                <FieldSet>
                  <FieldLegend>{'输入档位'}</FieldLegend>
                  <Input
                    accessibilityLabel="小号输入框"
                    value={title()}
                    onChange={({ value }) => title.set(value)}
                    size="sm"
                  />
                  <Input
                    accessibilityLabel="中号输入框"
                    value={title()}
                    onChange={({ value }) => title.set(value)}
                  />
                  <Input
                    accessibilityLabel="大号输入框"
                    value={title()}
                    onChange={({ value }) => title.set(value)}
                    size="lg"
                  />
                </FieldSet>
                <FieldSet>
                  <FieldLegend>{'输入状态'}</FieldLegend>
                  <RemoteTextEntry
                    activation={props.target === 'tv' ? 'confirm' : 'direct'}
                    label="短剧名称"
                    value={title()}
                    onChange={({ value }) => title.set(value)}
                    testID="gallery-title"
                  />
                  <RemoteTextEntry
                    activation={props.target === 'tv' ? 'confirm' : 'direct'}
                    label="只读信息"
                    value="共 80 集"
                    readonly
                    onChange={() => {}}
                  />
                  <RemoteTextEntry
                    activation={props.target === 'tv' ? 'confirm' : 'direct'}
                    label="不可编辑"
                    value="暂不可用"
                    disabled
                    onChange={() => {}}
                    testID="gallery-input-disabled"
                  />
                  <Field invalid>
                    <FieldLabel>{'短剧名称错误示例'}</FieldLabel>
                    <RemoteTextEntry
                      activation={props.target === 'tv' ? 'confirm' : 'direct'}
                      label="短剧名称错误示例"
                      value=""
                      invalid
                      description="请输入短剧名称"
                      onChange={() => {}}
                      testID="gallery-input-invalid"
                    />
                    <If when="请输入短剧名称">
                      <FieldError>{'请输入短剧名称'}</FieldError>
                    </If>
                  </Field>
                </FieldSet>
                <If when={props.target === 'tv'}>
                  <RemoteKeyboard
                    testID="gallery-remote-keyboard"
                    value={query()}
                    onInput={(value) => query.set(value)}
                    onBackspace={() => query.set(query().slice(0, -1))}
                    onClear={() => query.set('')}
                    onSubmit={submit}
                  />
                </If>
              </Section>
              <Section title="选择与调整">
                <Select
                  value={genre()}

                  disabled={selectDisabled()}
                  onOpen={() => {
                    if (disableNextSelectOpen()) {
                      disableNextSelectOpen.set(false);
                      result.set('题材选择已打开并禁用');
                      selectDisabled.set(true);
                    }
                  }}
                  onChange={({ value }) => {
                    genre.set(value);
                    result.set(
                      `题材：${options.find((item) => item.value === value)?.label ?? '未选择'}`,
                    );
                  }}
                  testID="gallery-select"
                  accessibilityLabel="题材"
                  items={options.map((option) => ({
                    value: option.value,
                    title: option.label,
                    disabled: 'disabled' in option ? !!option.disabled : undefined,
                  }))}
                />
                <Button
                  variant="ghost"
                  testID="gallery-select-disable-after-open"
                  onPress={() => disableNextSelectOpen.set(true)}
                  accessibilityLabel="打开后禁用题材选择"
                >
                  {'打开后禁用题材选择'}
                </Button>
                <View class="flex-row flex-wrap items-center gap-6">
                  <Checkbox
                    checked={checked()}
                    onChange={({ checked: value }) => checked.set(value)}
                    testID="gallery-checkbox"
                    accessibilityLabel="选择这条记录"
                  >
                    {'选择这条记录'}
                  </Checkbox>
                  <Checkbox
                    checked={false}
                    indeterminate={mixed()}
                    onChange={() => mixed.set(false)}
                    accessibilityLabel="部分选择"
                  >
                    {'部分选择'}
                  </Checkbox>
                  <Checkbox
                    checked={false}
                    disabled
                    onChange={() => {}}
                    testID="gallery-disabled-unchecked"
                    accessibilityLabel="不可选择"
                  >
                    {'不可选择'}
                  </Checkbox>
                  <Checkbox
                    checked
                    disabled
                    onChange={() => result.set('不应触发')}
                    testID="gallery-disabled-checked"
                    accessibilityLabel="已选且禁用"
                  >
                    {'已选且禁用'}
                  </Checkbox>
                  <Checkbox
                    checked={false}
                    indeterminate
                    disabled
                    onChange={() => result.set('不应触发')}
                    testID="gallery-disabled-mixed"
                    accessibilityLabel="部分选中且禁用"
                  >
                    {'部分选中且禁用'}
                  </Checkbox>
                  <Switch
                    checked
                    disabled
                    onChange={() => result.set('不应触发')}
                    testID="gallery-disabled-switch"
                    accessibilityLabel="开启且禁用"
                  >
                    {'开启且禁用'}
                  </Switch>
                  <Switch
                    checked={false}
                    disabled
                    onChange={() => result.set('不应触发')}
                    testID="gallery-disabled-switch-off"
                    accessibilityLabel="关闭且禁用"
                  >
                    {'关闭且禁用'}
                  </Switch>
                  <Switch
                    checked={enabled()}
                    onChange={({ checked: value }) => enabled.set(value)}
                    testID="gallery-switch"
                    accessibilityLabel="自动连播"
                  >
                    {'自动连播'}
                  </Switch>
                </View>
                <UiText testID="gallery-form-state">{`${checked() ? '已选择 1 项' : '未选择记录'} · 自动连播${enabled() ? '开启' : '关闭'}`}</UiText>
                <RadioGroup
                  value={choice()}

                  onChange={({ value }) => choice.set(value)}

                  accessibilityLabel="题材单选"
                  size={undefined}
                  disabled={selectionDisabled()}
                  testID="gallery-choice"
                >
                  <Each of={options} key={(option) => option.value}>
                    {(option) => (
                      <RadioGroupItem
                        value={option().value}
                        disabled={
                          selectionDisabled() || (option() as { disabled?: boolean }).disabled
                        }
                        testID={`${'gallery-choice'}-${option().value}`}
                      >
                        {option().label}
                      </RadioGroupItem>
                    )}
                  </Each>
                </RadioGroup>
                <Button
                  variant="outline"

                  testID="gallery-choice-disabled"
                  onPress={() => selectionDisabled.set(!selectionDisabled())}
                  accessibilityLabel="切换选择组可用性"
                >
                  {'切换选择组可用性'}
                </Button>
                <Button
                  variant="outline"

                  testID="gallery-slider-reset"
                  ref={(ref) => (sliderReset = ref)}
                  onPress={() => {
                    slider.set(35);
                    sliderCommitted.set(35);
                    sliderPreviews.set(0);
                    sliderCommits.set(0);
                    sliderCancels.set(0);
                    sliderReset?.focus();
                  }}
                  accessibilityLabel="重置音量"
                >
                  {'重置音量'}
                </Button>
                <RemoteSlider
                  value={slider()}
                  min={0}
                  max={100}
                  disabled={sliderDisabled()}
                  onChange={({ value }) => {
                    slider.set(Number(value));
                    sliderPreviews.set(sliderPreviews() + 1);
                  }}
                  onChangeEnd={({ value }) => {
                    sliderCommitted.set(value);
                    sliderCommits.set(sliderCommits() + 1);
                  }}
                  onCancel={() => sliderCancels.set(sliderCancels() + 1)}
                  testID="gallery-slider"
                  label="音量"
                />
                <Button
                  variant="ghost"
                  testID="gallery-slider-disable-after-edit"
                  onPress={() => setTimeout(() => sliderDisabled.set(true), 400)}
                  accessibilityLabel="调整中禁用音量"
                >
                  {'调整中禁用音量'}
                </Button>
                <UiText testID="gallery-slider-state">{`当前 ${slider()} · 已确认 ${sliderCommitted()}`}</UiText>
                <UiText
                  role="meta"
                  testID="gallery-slider-events"
                >{`调整 ${sliderPreviews()} 次 · 确认 ${sliderCommits()} 次 · 取消 ${sliderCancels()} 次`}</UiText>
              </Section>
              <GallerySearchRecipe />
            </If>
            <If when={shown('navigation')}>
              <Section title="导航与内容组织" viewRef={(ref) => anchors.set('navigation', ref)}>
                <Tabs
                  value={tab()}

                  onChange={({ value }) => tab.set(value)}

                  testID="gallery-tabs"
                >
                  <TabsList accessibilityLabel="内容分类" size={undefined}>
                    <Each of={options} key={(option) => option.value}>
                      {(option) => (
                        <TabsTrigger
                          value={option().value}
                          disabled={
                            selectionDisabled() || (option() as { disabled?: boolean }).disabled
                          }
                          testID={`${'gallery-tabs'}-${option().value}`}
                        >
                          {option().label}
                        </TabsTrigger>
                      )}
                    </Each>
                  </TabsList>
                </Tabs>
                <Button
                  variant="outline"
                  class="self-start"

                  testID="gallery-tabs-disabled"
                  onPress={() => selectionDisabled.set(!selectionDisabled())}
                  accessibilityLabel="切换标签组可用性"
                >
                  {'切换标签组可用性'}
                </Button>
                <Accordion
                  value={accordion()}
                  onChange={({ value }) => accordion.set(value)}
                  testID="gallery-accordion"
                >
                  <AccordionItem value="about">
                    <AccordionTrigger>关于这部短剧</AccordionTrigger>
                    <AccordionPanel>
                      <UiText>春山不负，共 80 集，已完结。</UiText>
                    </AccordionPanel>
                  </AccordionItem>
                  <AccordionItem value="history">
                    <AccordionTrigger>观看记录如何保存</AccordionTrigger>
                    <AccordionPanel>
                      <UiText>观看记录保存在当前设备。</UiText>
                    </AccordionPanel>
                  </AccordionItem>
                  <AccordionItem value="disabled" disabled>
                    <AccordionTrigger>暂不可用</AccordionTrigger>
                    <AccordionPanel>
                      <UiText>暂无内容</UiText>
                    </AccordionPanel>
                  </AccordionItem>
                </Accordion>
                <Disclosure
                  title="更多信息"
                  open={disclosure()}
                  onOpenChange={({ open }) => disclosure.set(open)}
                  testID="gallery-disclosure"
                >
                  <UiText>短剧信息以当前内容源为准。</UiText>
                </Disclosure>
                <Link label="项目文档" href="https://github.com/aston314/hongguo-tv" />
                <Link label="链接不可用" disabled />
                <View class="flex-row items-center gap-2">
                  <Kbd>{props.target === 'tv' ? '确认' : 'Enter'}</Kbd>
                  <UiText tone="muted">打开所选内容</UiText>
                </View>
              </Section>
              <GalleryNavigationRecipes />
            </If>
            <If when={shown('layers')}>
              <Section title="弹层与轻反馈" viewRef={(ref) => anchors.set('layers', ref)}>
                <View class="flex-row flex-wrap gap-3">
                  <Button
                    variant="outline"

                    onPress={() => dialog.set(true)}
                    ref={(ref) => (dialogSource = ref)}
                    testID="gallery-open-dialog"
                    accessibilityLabel="打开对话框"
                  >
                    {'打开对话框'}
                  </Button>
                  <Button
                    variant="outline"

                    onPress={() => {
                      confirmError.set(undefined);
                      confirm.set(true);
                    }}
                    ref={(ref) => (confirmSource = ref)}
                    testID="gallery-open-confirm"
                    accessibilityLabel="移除观看记录"
                  >
                    {'移除观看记录'}
                  </Button>
                  <Button
                    variant="outline"

                    onPress={() => panel.set(true)}
                    ref={(ref) => (panelSource = ref)}
                    testID="gallery-open-panel"
                    accessibilityLabel="打开侧栏"
                  >
                    {'打开侧栏'}
                  </Button>
                  <Button
                    variant="outline"

                    onPress={notify}
                    testID="gallery-toast"
                    accessibilityLabel="保存设置"
                  >
                    {'保存设置'}
                  </Button>
                </View>
                <View class="flex-row flex-wrap gap-3">
                  <DropdownMenu
                    trigger={
                      <Button testID="gallery-menu-trigger" variant="outline">
                        更多操作
                      </Button>
                    }
                  >
                    <DropdownMenuItem
                      testID="gallery-menu-details"
                      onSelect={() => result.set('已选择：details')}
                    >
                      查看详情
                    </DropdownMenuItem>
                    <DropdownMenuItem testID="gallery-menu-unavailable" disabled>
                      暂不可用
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      testID="gallery-menu-remove"
                      variant="destructive"
                      onSelect={() => result.set('已选择：remove')}
                    >
                      移除记录
                    </DropdownMenuItem>
                  </DropdownMenu>
                  <Popover
                    trigger={
                      <Button testID="gallery-popover-trigger" variant="outline">
                        观看记录说明
                      </Button>
                    }
                  >
                    <UiText>记录保存在当前设备，可随时移除。</UiText>
                  </Popover>
                  <View
                    tooltip={
                      <Tooltip testID="gallery-tooltip" disabled={props.target === 'tv'}>
                        {'关闭当前面板'}
                      </Tooltip>
                    }
                  >
                    <Button
                      variant="outline"

                      testID="gallery-tooltip-trigger"
                      onPress={() => result.set('面板已关闭')}
                      iconOnly={true}
                      accessibilityLabel="关闭面板"
                      icon="x"
                    ></Button>
                  </View>
                </View>
                <Button
                  variant="outline"
                  class="self-start"

                  onPress={() => pendingConfirm.set(true)}
                  testID="gallery-open-confirm-pending"
                  accessibilityLabel="确认等待示例"
                >
                  {'确认等待示例'}
                </Button>
                <Button
                  variant="outline"
                  class="self-start"

                  selected={confirmFailure()}
                  onPress={() => confirmFailure.set(!confirmFailure())}
                  testID="gallery-toggle-confirm-failure"
                  accessibilityLabel={confirmFailure() ? '确认失败已开启' : '切换确认失败'}
                >
                  {confirmFailure() ? '确认失败已开启' : '切换确认失败'}
                </Button>
                <Notice
                  message="网络暂时不可用，请稍后重试。"
                  error
                  retry={() => result.set('已请求重试')}
                />
              </Section>
            </If>
            <If when={shown('content')}>
              <Section title="内容与回退" viewRef={(ref) => anchors.set('content', ref)}>
                <View class="flex-row gap-6" style={{ maxWidth: unit(620, 860) }}>
                  <View style={{ width: unit(180, 260) }}>
                    <PosterCard
                      title="春山不负"
                      caption="共 80 集 · 已完结"
                      width={unit(180, 260)}
                      onPress={() => result.set('已选择春山不负')}
                      testID="gallery-poster"
                    />
                  </View>
                  <View style={{ width: unit(180, 260) }}>
                    <PosterCard
                      title="重返 1998：再一次走过漫长的人生"
                      caption="共 60 集"
                      width={unit(180, 260)}
                      selected
                      onPress={() => result.set('已选择重返 1998')}
                      testID="gallery-poster-selected"
                    />
                  </View>
                  <View style={{ width: unit(120, 160) }}>
                    <Cover title="封面暂不可用" height={unit(216, 240)} />
                  </View>
                </View>
                <ContinueCard
                  title="春山不负"
                  subtitle="第 12 集 · 上次看到 12:36"
                  position={756}
                  duration={1440}
                  label="继续观看"
                  onPress={() => result.set('继续第 12 集')}
                  buttonRef={() => {}}
                  accessibilityLabel="继续观看春山不负"
                />
                <ResultRow
                  title="春山不负"
                  description="共 80 集 · 已完结"
                  leading={<Avatar name="春" />}
                  action={{ label: '查看详情', onPress: () => result.set('查看春山不负详情') }}
                />
              </Section>
              <Section title="高频基础组件">
                <View style={{ maxWidth: unit(560, 760) }}>
                  <ExpandableText text={synopsis} testID="gallery-expandable" />
                </View>
                <RemovableChipGroup
                  label="已选条件"
                  values={chips()}
                  onRemove={({ id }) => chips.set(chips().filter((item) => item.id !== id))}
                  onClear={() => chips.set([])}
                  emptyAction={{ label: '重新选择', onPress: () => chips.set(initialChips) }}
                  testID="gallery-chips"
                />
                <SettingsSection title="偏好示例">
                  <SettingsRow
                    label="自动连播"
                    description="本集结束后继续播放下一集"
                    testID="gallery-settings-save-row"
                    error={settingsSaveError() ? '设置未能保存，请重试' : undefined}
                    onRetry={() => settingsSaveError.set(false)}
                    retryLabel="重试保存"
                  >
                    <Switch
                      testID="gallery-settings-toggle"

                      checked={enabled()}
                      onChange={({ checked: value }) => enabled.set(value)}
                      accessibilityLabel="内容区自动连播"
                    ></Switch>
                  </SettingsRow>
                  <SettingsRow label="内容源" description="来自当前内容库" value="当前内容源" />
                </SettingsSection>
              </Section>
              <GalleryBusinessRecipes />
            </If>
            <If when={shown('cinema')}>
              <Section title="影院控件" viewRef={(ref) => anchors.set('cinema', ref)}>
                <ThemeScope
                  appearance="dark"
                  class="bg-cinema"
                  style={{ padding: unit(32), borderRadius: unit(12) }}
                >
                  <View
                    class="flex-row items-center justify-between"
                    style={{ gap: unit(24), marginBottom: unit(32) }}
                  >
                    <View class="flex-row items-baseline" style={{ gap: unit(8) }}>
                      <CinemaText variant="title">重返1998</CinemaText>
                      <Text
                        class="text-cinema-muted tabular-nums"
                        style={{ fontSize: unit(14, 20) }}
                      >
                        第 {episode()} 集
                      </Text>
                    </View>
                    <CinemaButton
                      label="关闭播放"
                      icon={X}
                      iconOnly
                      quiet
                      onPress={() => result.set('关闭播放')}
                    />
                  </View>
                  <View class="flex-row items-center" style={{ gap: unit(20) }}>
                    <CinemaText variant="time">{clock(position())}</CinemaText>
                    <View class="flex-1 min-w-0" style={{ gap: unit(8) }}>
                      <Text class="text-cinema-foreground" style={{ fontSize: unit(14, 20) }}>
                        播放进度
                      </Text>
                      <CinemaSlider
                        label="播放进度"
                        value={position()}
                        max={120}
                        onChange={(value) => position.set(value)}
                        testID="gallery-cinema-slider"
                      />
                    </View>
                    <CinemaText variant="time">{clock(120)}</CinemaText>
                  </View>
                  <View
                    class="flex-row flex-wrap items-center justify-between"
                    style={{ gap: unit(24), marginTop: unit(24) }}
                  >
                    <View class="flex-row items-center" style={{ gap: unit(16) }}>
                      <CinemaButton
                        label={playing() ? '暂停' : '播放'}
                        icon={playing() ? Pause : Play}
                        iconOnly
                        onPress={() => playing.set(!playing())}
                        testID="gallery-play"
                      />
                      <CinemaButton
                        label="下一集"
                        icon={SkipForward}
                        iconOnly
                        disabled={episode() >= 18}
                        onPress={() => episode.set(Math.min(18, episode() + 1))}
                      />
                      <View class="flex-row items-center" style={{ gap: unit(20) }}>
                        <Icon
                          icon={volume() === 0 ? VolumeX : Volume2}
                          class="text-cinema-foreground"
                        />
                        <View style={{ width: unit(120) }}>
                          <CinemaSlider
                            label="音量"
                            value={volume()}
                            max={100}
                            compact
                            onChange={(value) => volume.set(value)}
                          />
                        </View>
                      </View>
                    </View>
                    <View class="flex-row items-center" style={{ gap: unit(16) }}>
                      <View style={{ width: unit(200) }}>
                        <CinemaSelect
                          label="播放速度"
                          value={rate()}
                          items={[
                            { value: '0.75', title: '0.75×' },
                            { value: '1', title: '1.0×' },
                            { value: '1.25', title: '1.25×' },
                            { value: '1.5', title: '1.5×' },
                            { value: '2', title: '2.0×' },
                          ]}
                          onChange={(value) => rate.set(value)}
                        />
                      </View>
                      <CinemaButton
                        label="选集"
                        onPress={() => episodePanel.set(true)}
                        testID="gallery-open-episode-panel"
                      />
                      <CinemaButton
                        label="全屏"
                        icon={Maximize}
                        iconOnly
                        onPress={() => result.set('切换全屏')}
                      />
                    </View>
                  </View>
                </ThemeScope>
                <UiText role="meta">
                  {`${props.target === 'tv' ? '确认进入调整，左右预览，再次确认提交，返回取消。' : '可拖动或用方向键调整，结束调整后提交。'}样例进度 00:36 / 02:00，无真实视频。`}
                </UiText>
              </Section>
              <Section title="选集">
                <View style={{ gap: unit(12) }}>
                  <Each of={[0, 1, 2]}>
                    {(row) => (
                      <View class="flex-row" style={{ gap: unit(12) }}>
                        <Each of={[1, 2, 3, 4, 5, 6]}>
                          {(column) => (
                            <View class="flex-1">
                              <Button
                                variant="outline"

                                size="lg"
                                selected={episode() === row() * 6 + column()}
                                onPress={() => episode.set(row() * 6 + column())}
                                accessibilityLabel={String(row() * 6 + column())}
                              >
                                {String(row() * 6 + column())}
                              </Button>
                            </View>
                          )}
                        </Each>
                      </View>
                    )}
                  </Each>
                  <View
                    class="flex-row items-center"
                    style={{ gap: unit(16), marginTop: unit(12) }}
                  >
                    <Button
                      variant="outline"

                      disabled
                      onPress={() => {}}
                      accessibilityLabel="下一集"
                    >
                      <Icon icon={SkipForward} />
                      {'下一集'}
                    </Button>
                    <UiText role="meta">已是最后一集</UiText>
                  </View>
                </View>
              </Section>
              <Section title="播放状态">
                <GalleryCinemaRecipe />
              </Section>
              <EpisodePanel
                open={episodePanel()}
                onClose={() => episodePanel.set(false)}
                cinema
                label="选集"
              >
                <CinemaText variant="title">选集 · 示例</CinemaText>
                <View class="flex-row" style={{ gap: unit(12) }}>
                  <Each of={[1, 2, 3, 4]}>
                    {(number) => (
                      <View class="flex-1">
                        <CinemaButton
                          label={`第 ${number()} 集`}
                          selected={number() === episode()}
                          onPress={() => {
                            episode.set(number());
                            episodePanel.set(false);
                          }}
                        />
                      </View>
                    )}
                  </Each>
                </View>
              </EpisodePanel>
            </If>
            <If when={shown('feedback')}>
              <Section title="加载与反馈" viewRef={(ref) => anchors.set('feedback', ref)}>
                <InlineStatus status="loading" message="正在加载短剧" />
                <InlineStatus status="success" message="设置已保存" />
                <InlineStatus
                  status="error"
                  message="加载失败"
                  action={{ label: '重试', onPress: () => result.set('已请求重试') }}
                />
                <MediaProgress value={35} max={100} label="传输进度" detail="35 / 100" />
                <MediaProgress indeterminate label="正在连接" />
                <View class="flex-row gap-6">
                  <View class="flex-1">
                    <ContentSkeleton variant="result" />
                  </View>
                  <View style={{ width: unit(140, 180) }}>
                    <ContentSkeleton variant="poster" />
                  </View>
                </View>
                <ContentSkeleton variant="text" />
                <SkeletonRegion label="正在加载片库" class="flex-row" style={{ gap: unit(20) }}>
                  <Each of={[1, 2, 3]}>
                    {() => (
                      <View style={{ width: unit(160, 180), gap: unit(12) }}>
                        <Skeleton style={{ width: '100%', height: unit(216, 243) }} />
                        <Skeleton style={{ width: '72%', height: unit(14, 18) }} />
                        <Skeleton style={{ width: '42%', height: unit(12, 16) }} />
                      </View>
                    )}
                  </Each>
                </SkeletonRegion>
              </Section>
              <Section title="空状态与恢复">
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Icon icon={History} />
                    </EmptyMedia>
                    <EmptyTitle>暂无观看记录</EmptyTitle>
                    <EmptyDescription>看过的短剧会出现在这里。</EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button
                      variant="outline"
                      onPress={() => result.set('已选择浏览短剧')}
                      accessibilityLabel="浏览短剧"
                    >
                      {'浏览短剧'}
                    </Button>
                  </EmptyContent>
                </Empty>
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Icon icon={CircleAlert} class="text-destructive" />
                    </EmptyMedia>
                    <EmptyTitle>短剧加载失败</EmptyTitle>
                    <EmptyDescription>请检查网络后重试。</EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button
                      variant="outline"
                      onPress={() => result.set('已请求重新加载')}
                      accessibilityLabel="重新加载"
                    >
                      {'重新加载'}
                    </Button>
                  </EmptyContent>
                </Empty>
                <Notice
                  message="正在显示上次加载的内容。"
                  retry={() => result.set('已请求刷新')}
                  retryLabel="刷新"
                />
              </Section>
              <GalleryTransferRecipe />
            </If>
            <If when={!!result()}>
              <InlineStatus message={result()} testID="gallery-result" />
            </If>
          </View>
        </Scroll>
        <Dialog
          open={dialog()}

          onOpenChange={({ open }) => dialog.set(open)}

          accessibilityLabel="观看记录"
          onOpen={() => dialogAction?.focus()}
          onClose={() => {
            (() => dialogSource?.focus())();
          }}
        >
          <DialogContent testID="gallery-dialog">
            <DialogHeader>
              <DialogTitle>
                <Text testID="gallery-dialog">{'观看记录'}</Text>
              </DialogTitle>
              <DialogDescription>{'记录保存在当前设备。'}</DialogDescription>
            </DialogHeader>
            <UiText>春山不负 · 第 12 集</UiText>
            <DialogFooter>
              {
                <Button
                  variant="default"
                  onPress={() => dialog.set(false)}
                  accessibilityLabel="完成"
                  ref={(ref) => {
                    dialogAction = ref;
                  }}
                >
                  {'完成'}
                </Button>
              }
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <ConfirmDialog
          open={confirm()}
          title="移除这条观看记录？"
          description="移除后无法恢复，短剧仍可正常观看。"
          confirmLabel="移除记录"
          destructive
          error={confirmError()}
          onOpenChange={({ open }) => confirm.set(open)}
          onConfirm={() => {
            if (confirmFailure()) {
              confirmError.set('演示操作失败，请重试。');
              confirmFailure.set(false);
              return;
            }
            result.set('记录已移除');
            confirm.set(false);
          }}
          onCancel={() => result.set('已保留观看记录')}
          returnFocus={() => confirmSource?.focus()}
          testID="gallery-confirm"
        />
        <SidePanel
          open={panel()}
          title="选集"
          onOpenChange={({ open }) => panel.set(open)}
          returnFocus={() => panelSource?.focus()}
          testID="gallery-panel"
        >
          <UiText>共 80 集 · 已完结</UiText>
          <Button
            variant="outline"

            selected
            onPress={() => {
              result.set('选择第 12 集');
              panel.set(false);
            }}
            accessibilityLabel="第 12 集"
          >
            {'第 12 集'}
          </Button>
        </SidePanel>
        <ConfirmDialog
          open={pendingConfirm()}
          title="正在移除示例记录"
          description="等待状态保留取消入口。"
          confirmLabel="移除记录"
          pending
          destructive
          onOpenChange={({ open }) => pendingConfirm.set(open)}
          onConfirm={() => {}}
          testID="gallery-confirm-pending"
        />
        <Toaster />
      </View>
    </>
  );
}

/** Development evidence only: values come from the running host, never from a target label. */
function HostMetrics() {
  const measured = signal({ width: 0, height: 0 });
  return (
    <View style={{ gap: 8 }}>
      <UiText
        role="meta"
        testID="gallery-host-metrics"
      >{`window ${windowSize().width}×${windowSize().height} · pixels/point ${pixelRatio()} · text ${fontScale()} · insets ${safeArea().top}/${safeArea().right}/${safeArea().bottom}/${safeArea().left} · layout ${measured().width}×${measured().height} · reduced ${reduceMotion()}`}</UiText>
      <View
        onLayout={({ bounds }) => measured.set(bounds.size)}
        style={{ width: 120, minHeight: 36 }}
      >
        <Button variant="outline" onPress={() => {}} accessibilityLabel="度量按钮">
          {'度量按钮'}
        </Button>
      </View>
    </View>
  );
}
