# @hongguo/ui

官方基础组件从 `nsh-longbridge` **直接转出**，不在本包保留同名实现、适配器或旧属性。组件的属性、尺寸、样式、状态、焦点和动效均采用锁定版本的官方 API。版本与主题来源见 [DESIGN](../../DESIGN.md#来源与维护)。

```tsx
import { Button, Input, Checkbox } from '@hongguo/ui';

<Button loading={saving()} onPress={save}>保存</Button>
<Input accessibilityLabel="手机号" value={phone()} onChange={({ value }) => phone.set(value)} />
<Checkbox checked={checked()} onChange={({ checked }) => selected.set(checked)}>选择记录</Checkbox>
```

Button 的文案是 children，等待用 `loading`，原生引用用 `ref`；Select 使用 `items: { value, title, disabled? }[]`。Tabs、Field、Dialog 等按官方子组件组合，不再接受旧的 `label/options/footer` 等二次 API。官方内置图标使用 `Button iconOnly icon="x"` 并提供可访问名称；完整 Lucide SVG 或头像放入普通 Button 的内容槽，不能用会隐藏 children 的 iconOnly。页面只提供布局和业务值，不覆盖基础控件的颜色、圆角、内距或行为。

完整基础 API 以各入口生成的 `.nsh/types/nsh-longbridge.d.ts` 为准；[官方组件说明](https://github.com/longbridge/nsh-longbridge/tree/a430e34fc24ef80eb630e0f2afe8a5a75974e771/docs/components)是设计与行为依据。不要编辑 `.nsh/`。

## 本包保留什么

| 业务／官方缺失能力                    | 代码 owner                                                                                                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 中文内容字号、业务状态与错误／提示    | [UiText](./src/display.tsx)；Notice／InlineStatus 是官方 Alert 的业务组合                                                                                         |
| 影视骨架、媒体比例和状态组合          | [ContentSkeleton、MediaProgress](./src/display.tsx)，内部使用官方 Skeleton／Progress                                                                              |
| 搜索建议与提交、TV 确认编辑／遥控键盘 | [SearchInput](./src/search-input.tsx)、[SearchField／RemoteTextEntry](./src/remote-text-entry.tsx)、[RemoteKeyboard](./src/remote-keyboard.tsx)                   |
| TV 预览／应用／取消调整               | [RemoteSlider](./src/remote-slider.tsx)；普通滑杆直接用官方 Slider                                                                                                |
| 目的地、来源和集合方向键              | [NavigationItem](./src/navigation-item.tsx)、[CardControls](./src/card-controls.tsx)、[SourceFocus](./src/source-focus.tsx)；后两者只管理业务焦点，不绘制基础控件 |

TV 焦点由 `foundation.tvFocusClass(role)` 描述：角色只改变控件自身（按钮、图标、chip、行、键盘、播放器、输入框），海报由 `PosterCard` 的 `focused` 状态贴边描边并轻抬封面；页面不另画外环，原生 `TvRemote` 也不叠加。二元设置使用 `SettingsToggleRow`：整行是 switch 焦点，右侧官方 Switch 只显示状态，确认键切换。
| 异步确认、官方 Sheet 上的侧板、工具栏与折叠内容 | [overlay](./src/overlay.tsx)；确认使用官方 AlertDialog，侧板使用官方 Sheet，普通 Dialog／Popover／DropdownMenu／Tooltip／Toaster 直接使用官方组件 |
| 设置、筛选、日期、选季与榜单 | 对应 SettingsRow／SettingsSection／FilterChoices／ChoiceList／DateChoice／SeasonChoice／RankingCard／RadarTable 源文件 |
| 影视封面、继续观看、选集与影院布局 | [content](./src/content.tsx)、[player](./src/player.tsx)；内部动作和滑杆使用官方组件 |

图标直接从 `nsh-icon` 导入 `Icon`，从 `nsh-icon-lucide` 导入图标常量；不经本包包装或转出。与 Longbridge 控件的有限 `IconName` 区分，尺寸和颜色规则见 [统一图标](../../DESIGN.md#统一图标)。

业务状态与请求留在 `packages/app`；本包不读取网络、账号、存储或媒体服务。内部直接导入对应 owner，不循环导入包根。官方组件不够用时先确认确实缺失，再新增有明确业务职责的组合，不重建基础控件。

返回、目的地、日期、选季、搜索建议和设置入口组合使用官方 Button。DateChoice 默认显示一行，`strip` 将星期与月日上下排列，辅助功能名称始终包含完整日期。选季状态和长说明放在固定高度的动作外并自然增高。影视卡片的 CardRoot 不用于普通按钮。 ContinueCard 的 `buttonRef` 与 `detailButtonRef` 分别提供续播和详情入口的来源引用，调用方将返回焦点交还实际触发入口。影院中的官方控件通过 ThemeScope 采用官方深色外观，不覆盖其颜色。

RadarTable 使用官方 DataTable 的默认表头、单元格和数字对齐；业务列通过官方 `autoFit`／`fitPadding`／宽度边界描述内容空间，内距来自官方 token。读取详情的状态附在原有标题后，不替换行身份，不创建第二套表格绘制。

## 主题与验收

`DESIGN.md` 只补官方没有的品牌、影视、影院与内容语义。官方 token 由锁定依赖的 Rust registry／resolver 生成。执行 `pnpm design:codegen` 后用 `pnpm design:codegen --check` 检查漂移，不能手改主题或生成类型。

日常只保留两个 Web 入口：

```sh
pnpm ui:preview                       # 页面和业务组合，可切换桌面／TV、浅深
pnpm ui:preview --data live          # 产品页使用真实 Rust core；业务样例仍为合成状态
pnpm ui:test                          # 两种布局的自有交互测试与生产页面截图
pnpm ui:test --target tv              # 只验证 TV 布局；仍使用 Web 宿主
```

基础组件与图标通用行为交由官方库测试；本包负责业务值、来源身份、确认／取消及失败恢复。普通类型与编译检查使用根 `check`／`build`，许可证和依赖锁由正常依赖流程管理，不维护重复 SVG 资源链。截图及来源清单位于 `artifacts/ui/web/<target>/`，合成数据不能证明真实功能验收。

原生遥控、IME、弹层和媒体能力保留对应定向宿主验收。历史原生适配 fixture 仅通过 `@hongguo/ui/testing/gallery` 显式装配，不作为日常基础组件门禁；官方兼容 probe 在依赖升级时按需执行。开放问题和证据统一见 [功能台账](../../docs/feature-ledger.md)。
