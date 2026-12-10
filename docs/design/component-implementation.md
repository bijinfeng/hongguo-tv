# 基础组件当前实现与覆盖

这是组件归属与覆盖矩阵；视觉规范见 [DESIGN](../../DESIGN.md)，API 见 [UI 包](../../packages/ui/README.md)，真实证据与开放失败统一见 [功能台账](../feature-ledger.md#基础组件还原)。画廊数据不代表产品真实流程通过。

## 八组覆盖矩阵

| 设计组     | 官方组件，包根直接转出                                                                               | 本地保留的缺失能力与业务组合                                                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 基础       | Card、Badge、Avatar、Separator、Icon                                                                 | UiText 内容角色、品牌 Logo                                                                                                                                                             |
| 按钮与选择 | Button（含 iconOnly）、Checkbox、Switch、RadioGroup／Item、ToggleGroup／Item                         | CardControls／CardControl／SourceFocus 只管理方向键或来源生命周期；NavigationItem 只提供目的地身份                                                                                     |
| 输入与表单 | Input、Field 及其子组件、Select、Slider                                                              | SearchInput／SearchField 搜索业务；RemoteTextEntry、RemoteKeyboard、RemoteSlider 补遥控确认编辑与预览提交                                                                              |
| 导航       | Tabs／List／Trigger、Pagination、Kbd／Group、Accordion                                               | ChoiceList、返回／路径组合；本地 Disclosure、Link和工具栏                                                                                                                              |
| 弹层       | Dialog 及其子组件、AlertDialog、DropdownMenu、Popover、Tooltip、Sheet                                | 异步 ConfirmDialog；本仓 SidePanel（官方 Sheet 上的标题／滚动／动作组合）／EpisodePanel；Android RemoteFocusScope                                                                      |
| 内容       | DataTable、Card                                                                                      | Cover、PosterCard、ContinueCard、StoryFeature、ResultCard／Row、RankingCard、RadarTable、DateChoice、SeasonChoice、SettingsRow／Section、ActionRow、ExpandableText、RemovableChipGroup |
| 观看       | 内部操作使用官方 Button／Slider／Select                                                              | Cinema 家族、EpisodeRange／Rail、媒体身份和影院布局；不接管媒体状态 owner                                                                                                              |
| 反馈       | Spinner、Skeleton、Progress、Toaster／toast、Empty、Alert／AlertTitle／AlertDescription／AlertAction | Notice／InlineStatus（官方 Alert 的业务组合，等待态用官方 Spinner）、ContentSkeleton、SkeletonRegion、MediaProgress、DownloadProgress、ContentArrival                                  |

官方已有组件不保留本地同名实现或薄包装。Button 文案用 children、等待用 loading、引用用 ref；Field／Tabs／Dialog 直接组合官方子组件。已删除旧 IconButton、TextInput、ChoiceGroup、Segmented、Surface、SkeletonBlock 与 ToastRegion 等二次 API。图标直接从 `nsh-icon` 导入 `Icon`，不增加本地适配器；完整 Lucide 常量与 Longbridge 控件内置的 `IconName` 分开使用。

## 状态与验收边界

官方 variant、四档尺寸、busy、selected、disabled、焦点、动效与无障碍规则原样采用。特别是 loading 使用官方 busy 语义，不把它强改为 disabled；选择态不恢复旧 accent 色；Toast 的 Escape 行为采用官方默认（不关闭）。业务异步确认不在请求完成前关闭，SearchField 的提交防重由搜索组合负责。

主题默认值来自锁定 Longbridge 的 Rust registry／resolver；红果只增加官方缺失的品牌、影视、影院与内容语义。生成器测试与来源一致性检查不代表原生组件和页面已全部验收。

本轮基础 API 删除、源码接线与雷达表来源／身份回归已有定向检查；页面、组件板与大字号已有 Android 绘制证据，原生弹层初始／返回焦点及 Select 禁用后提交在 NSH 0.8.0 上仍有开放失败（0.9.0 尚未重测）。全页面重排、真实数据、API34 遥控／IME 与播放器真实流程验收未完成，不能把旧组件板截图或依赖接入阶段的 verify 结果套用到本轮源码。确切结果见 [当前验收](../feature-ledger.md#基础组件还原)与[活跃任务](../../openspec/changes/adopt-nsh-longbridge-design-system/tasks.md)。
