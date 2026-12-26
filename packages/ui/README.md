# packages/ui

官方基础组件直接从 `nsh-ui` 导入，本包不再二次导出，也不保留同名实现、适配器或旧属性。组件的属性、尺寸、样式、状态、焦点和动效均采用锁定版本的官方 API。版本与主题来源见 [DESIGN](../../DESIGN.md#来源与维护)。

```tsx
import { Button, Input, Checkbox } from 'nsh-ui';
import { Controls } from './src';

<Button loading={saving()} onPress={save}>保存</Button>
<Input accessibilityLabel="手机号" value={phone()} onChange={({ value }) => phone.set(value)} />
<Checkbox checked={checked()} onChange={({ checked }) => selected.set(checked)}>选择记录</Checkbox>
<Controls>红果自己的业务组合</Controls>
```

Button 的文案是 children，等待用 `loading`，原生引用用 `ref`；Select 使用 `items: { value, title, disabled? }[]`。Tabs、Field、Dialog 等按官方子组件组合，不再接受旧的 `label/options/footer` 等二次 API。官方内置图标使用 `Button iconOnly icon="x"` 并提供可访问名称；完整 Lucide SVG 或头像放入普通 Button 的内容槽，不能用会隐藏 children 的 iconOnly。产品与测试代码都直接从官方入口导入基础控件；`packages/ui` 只导出红果自己的业务组合和设计辅助。页面只提供布局和业务值，不覆盖基础控件的颜色、圆角、内距或行为。

完整基础 API 以各入口生成的 `.nsh/types/nsh-ui.d.ts` 为准；[官方组件说明](https://github.com/native-shell/nsh-ui/tree/eecc489a88380abb39e5d07a77f4a8a261301714/docs/components)是设计与行为依据。不要编辑 `.nsh/`。

## 本包保留什么

| 业务／官方缺失能力                              | 代码 owner                                                                                                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 中文内容字号、业务状态与错误／提示              | [UiText](./src/display.tsx)；Notice／InlineStatus 是官方 Alert 的业务组合                                                                                         |
| 影视骨架、共享海报几何与状态组合                | [ContentSkeleton、MediaProgress](./src/display.tsx)，内部使用官方 Skeleton／Progress；`posterCoverHeight`／`compactPosterWidth` 供卡片、骨架和虚拟列表共用        |
| 搜索建议与提交、TV 确认编辑／遥控键盘           | [SearchInput](./src/search-input.tsx)、[SearchField／RemoteTextEntry](./src/remote-text-entry.tsx)、[RemoteKeyboard](./src/remote-keyboard.tsx)                   |
| TV 预览／应用／取消调整                         | [RemoteSlider](./src/remote-slider.tsx)；普通滑杆直接用官方 Slider                                                                                                |
| 目的地、来源和集合方向键                        | [NavigationItem](./src/navigation-item.tsx)、[CardControls](./src/card-controls.tsx)、[SourceFocus](./src/source-focus.tsx)；后两者只管理业务焦点，不绘制基础控件 |
| 异步确认、官方 Sheet 上的侧板、工具栏与折叠内容 | [overlay](./src/overlay.tsx)；确认使用官方 AlertDialog，侧板使用官方 Sheet，普通 Dialog／Popover／DropdownMenu／Tooltip／Toaster 直接使用官方组件                 |
| 设置、筛选、日期、选季与榜单                    | 对应 SettingsRow／SettingsSection／FilterChoices／ChoiceList／DateChoice／SeasonChoice／RankingCard 源文件                                                        |
| 影视封面、继续观看、选集与影院布局              | [content](./src/content.tsx)、[player](./src/player.tsx)；内部动作和滑杆使用官方组件                                                                              |

TV 采用「反色轻抬」。`AppRoot`／预览入口通过 `UiTarget` 提供产品作用域，共享控件使用 `focusClass(role)`，只用于 TV 的组合使用 `tvFocusClass(role)`；桌面采用官方默认。动作、图标、chip、键盘和播控反色并轻抬 1.04，整行反色不缩放；子内容用 `focusTextClass()` 同步前景。导航与有选中表面的选项不在文字前重复加勾选，也不保留空图标位；选择语义和功能图标保留。`SelectionMark` 仅用于海报独立角标。`PosterCard` 只描封面边缘并轻抬；输入保留错误边界，滑杆改变轨道／滑块。减少动效去掉缩放与过渡。页面不另画外环，原生 `TvRemote` 只绘制阅读停靠提示。二元设置使用 `SettingsToggleRow`：整行是 switch 焦点，右侧官方 Switch 只显示状态，确认键切换。业务预览的「遥控焦点」组合覆盖焦点、选择、禁用、只读、错误及弹层返回。

图标直接从 `nsh-icon` 导入 `Icon`，从 `nsh-icon-lucide` 导入图标常量；不经本包包装或转出。与 nsh-ui 控件的有限 `IconName` 区分，尺寸和颜色规则见 [统一图标](../../DESIGN.md#统一图标)。

业务状态与请求留在 `packages/app`；本包不读取网络、账号、存储或媒体服务。内部直接导入对应 owner，不循环导入包根。官方组件不够用时先确认确实缺失，再新增有明确业务职责的组合，不重建基础控件。

返回、目的地、日期、选季、搜索建议和设置入口组合使用官方 Button。DateChoice 默认显示一行，`strip` 将星期与月日上下排列，辅助功能名称始终包含完整日期。选季状态和长说明放在固定高度的动作外并自然增高。影视卡片的 CardRoot 不用于普通按钮。 ContinueCard 的 `buttonRef` 与 `detailButtonRef` 分别提供续播和详情入口的来源引用，调用方将返回焦点交还实际触发入口。影院中的官方控件通过 ThemeScope 采用官方深色外观，不覆盖其颜色。

设置行与有独立操作的结果行使用官方 `Item` 系列承担表面、内容/动作布局和错误 footer；整行本身可点击的入口仍由 `Button` 或 `CardRoot` 承担，不把非交互的 `Item` 伪装成按钮。

桌面导航的常驻选中表面由 `NavigationItem` 组合拥有：外层使用 `navigation-selected`，内部 Button 使用官方 `link` variant 的无填充状态。`ChoiceList` 的选中项同样由外层使用 `choice-selected` 承托，内部 Button 使用官方 `link` variant；未选中项继续使用官方 `ghost`。Button 仍提供尺寸、按压、焦点、禁用与可访问状态，不注入或改写它的颜色 token。

这两种组合通过本地官方 `ThemeScope` 将 `link-hover-underline` 设为 0，避免选中项在 hover／按下时出现链接下划线。作用域不影响产品中的真实链接，也不改变选中表面和输入行为。

## 手机端组合

`packages/ui/src/mobile` 是移动端自己的业务组合层，不进入桌面／TV 的包根入口；`packages/app/src/mobile` 只从 `../../../ui/src/mobile` 导入。官方基础控件仍然直接使用 `nsh-ui`（Button、ToggleGroup、Tabs、Switch、Progress、Empty、Sheet、Toaster 等），本层只补红果移动端的材质、内容卡片与版式组合：

- 材质：`mobileGlassStyle`／`MobileGlass`／`MobilePlayerGlass` 是唯一玻璃入口；`glassTierFor` 按宿主与版本分档（Android 13+ 系统玻璃 + 模糊回退，Android 12 模糊 + 染色，Android 8–11 与无模糊宿主不透明经典），`effectiveNavStyle` 让用户选择的经典或无模糊宿主回退经典。内容卡片使用 `mobileCardStyle`，不透明。
- 控件组合：`MobileButton`（accent／soft／cream／glass／outline／ghost 五种变体与三档尺寸）、`MobileIconButton`、`MobileChip`、`MobileChoiceChips`（墨色／强调色与单行横滑）、`MobileSegmented`、`MobileSectionTabs`、`MobileSwitch`／`MobileSwitchRow`（页面／影院色调）、`MobileProgressBar`（页面／影院色调）、`MobileSearchPill`、`MobileTextButton`、`MobileActButton`、`MobileEpisodeButton`、`MobilePlayerGlassButton`。
- 内容组合：`MobileCover`、`MobilePosterCard`、`MobileContinueCard`、`MobileListRow`、`MobileCoverRow`、`MobileMenuRow`、`MobileFilterCard`、`MobileSettingRow`、`MobileCardGroup`、`MobileHeroCard`、`MobileBrand`、`MobileStatTile`、`MobileAccountCard`、`MobileEmpty`、`MobileText`／`MobileTag`／`MobileSectionHeading`。
- 外壳组合：`MobileNavBar`（58 高、最大宽 388、侧距 22、底距 28；点击或横向拖动切换，选中水滴指示器带触感；玻璃／经典共用同一可访问语义）与 `MobileNavDock`（绝对定位在安全区上方，页面底部预留 138 清除高度）；`MobileSheet` 基于官方 `Sheet` 的底部玻璃面板，内容区独立滚动并可传 `footer` 固定底部操作行；`tone='cinema'` 时内容使用深色影院主题与播放器玻璃 token。

`packages/ui/dev/MobileBoard.tsx` 是组件板（`cargo xtask ui preview --target mobile` 的「业务组合 → 手机组件」），对应设计稿 V1 的「组件与玻璃」与各页基础元素；`packages/app/test/mobile-components.tsx` 在 Web harness 中驱动其选择、切换、弹层、底栏点击与拖拽。移动端主题色板与玻璃材质 token 在 `theme.mobile.json`，由 `tooling/xtask/src/design_tokens.rs` 校验；官方语义 seed 由移动端主题覆盖以得到桌面同源的中性明暗表面与玫红强调色，不复制官方组件 token；玻璃材质按 NSH 官方 Liquid Glass 指引使用 `glassEffect`/`glassTintColor`，Web 与旧宿主使用中性模糊回退。

## 主题与验收

`ProviderFilter` 只在有多个选项时提供官方 Select；单来源不渲染占位。来源身份不作为内容卡片或详情标题的胶囊，异常由 `ProviderNotice` 提供名称和恢复操作。显示规则与身份边界见 [DESIGN](../../DESIGN.md#overview)。

`DESIGN.md` 只补官方没有的品牌、影视、影院与内容语义。官方基础语义色由 `nsh-base` 提供，`button-*`、`input-*`、`dialog-*`、`menu-*` 等组件 token 由 `nsh-ui` 自动派生；`theme.json`／`theme.tv.json` 只写红果自有颜色、内容字级，以及产品布局直接度量的 `spacing`、`text-control`、`control-height-*`、`icon-size-*`。不复制官方主题、不维护主题摘要，也不生成主题类型；内容字级比例在 `src/typography.ts`，间距与圆角从官方 seed 推导。

日常只保留两个 Web 入口：

```sh
cargo xtask ui preview                # 页面和业务组合，可切换桌面／TV、浅深；TV 带遥控器浮层
cargo xtask ui test                   # 真实 Rust API 页面回归；边界状态才用显式网络桩
cargo xtask ui test --target tv       # 只验证 TV 布局；仍使用 Web 宿主
```

基础组件与图标通用行为交由官方库测试；本包负责业务值、来源身份、确认／取消及失败恢复。普通类型与编译检查使用根 `check`／`build`，许可证和依赖锁由正常依赖流程管理，不维护重复 SVG 资源链。截图及来源清单位于 `artifacts/ui/web/<target>/`，页面数据来自真实 Rust API；显式网络桩只覆盖边界，不能证明真实功能验收。

原生遥控、IME、弹层和媒体能力保留对应定向宿主验收。日常预览与测试只装配 `BusinessGallery` 和真实生产页，不提供官方基础组件板；官方兼容 probe 在依赖升级时按需执行。开放问题和证据统一见 [功能台账](../../docs/feature-ledger.md)。
