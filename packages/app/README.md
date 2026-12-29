# Shared application

生产入口分别导入 `packages/app/src/desktop`、`src/tv` 或 `src/mobile` 的 `App`／`NativeApp`。根出口只提供中性类型与诊断 API，不重导出目标端页面。`src/shared/AppRoot.tsx` 接收目标端 store 工厂，每次挂载只创建一个业务 store 与更新控制器；`src/NativeApp.tsx` 只拥有 Core／transport 生命周期，启动反馈与应用视图由目标入口提供。三端 `Pages.tsx` 各自拥有 NavStack／NavPage、页面树、过渡和 Back，按路由对象身份向页面传递活跃性。

`src/navigation-policy.ts` 只定义中性导航上下文、决策和前置顺序，不提供按产品身份分派的兼容工厂。三端 `navigation.ts` 提供显式策略与 store 工厂；共享 `createStore` 必须接收策略及语义呈现端口。各端 `presentation.ts` 拥有真实 refs、宿主焦点、来源登记、延迟恢复、退出／更新弹层和移动片库页签；store 只持有不透明来源令牌及路由／意图围栏。直接挂载目标页面的夹具须使用对应工厂与 PresentationContext，不能创建第二个 store。

`src/store.ts`、领域状态、动作契约和请求生命周期保持共享；Desktop／TV／Mobile 页面编排分别归 `src/desktop/`、`src/tv/`、`src/mobile/`。中性模块不保留产品分派 presenter；`src/pages/` 只承载领域模型、契约、被动显示或确实一致的机制。来源登记与恢复归目标端，稳定 testID、来源限定业务身份和共享 owner／epoch 语义保持一致，不复制业务 owner。三端 `Player.tsx` 各自拥有页面树与输入：Desktop 拥有窗口、键鼠、侧栏和菜单，TV 拥有全屏舞台、遥控分层与焦点，Mobile 拥有手势、控制层与 Sheet。`shared/player/session.ts` 是唯一播放业务 owner，统一协调媒体租约、进度、统计、连播与生命周期暂停；媒体视图和只读诊断 HUD 可共享，但不拥有目标端的弹层、焦点或导航。旧共享播放页和 `PlayerViewLayout` 开关契约已退役。

各端 `Settings.tsx` 直接组合自身面板、tab／rail／移动下钻、滚动和编辑器；`pages/settings/content.tsx` 仅共享元数据与选项，不再提供 renderer 字典或公共交互页面。来源插件请求与校验保留一个中性 controller，草稿、编辑／确认弹层、refs 和焦点恢复归各端。设置持久化仍由同一个 settings owner 负责；账号面板同时检查所属路由与面板的活跃性。

Desktop／TV 的账号页面与设置账号面板各自拥有登录 Dialog、地区选择、编辑激活、完成／取消／关闭及返回焦点；Mobile 使用独立 `AccountLogin.tsx` 和真实 `account-login` 路由，不用全屏 Dialog 或 `mobilePage` 分支。`account-state.ts` 与 `pages/account/page-state.ts` 只保留认证数据、请求／轮询、验证和活跃／代次围栏；共享登录片段仅绘制被动 QR／MFA 状态。Back 在 pop 前失效尝试，成功只完成获准的登录路由，不重复取消或恢复。AccountLibrary 共享导入／同步操作，确认弹层与来源恢复归目标端；已接纳写入必须按原回执对账，不能把取消表述成回滚。

海报、搜索、日历、榜单和个人列表由目标端拥有实际页面、卡片、筛选、滚动、游标与恢复策略，不通过共享页面的布局开关或组件字典换皮。共享模型只提供请求、身份与数据投影；通用 List 的键／回收／读取锚点机制属于 UI 库，不依赖 Drama 或产品身份。目标集合以来源限定身份登记焦点。`browse-pagination.ts` 只拥有唯一业务 cursor；各端分页桥接拥有等待反馈、滚动测量和重试焦点，已有 cursor 只能绑定一次。

固定目标的 Web 验收入口使用同一端型出口；只有需要运行时切换两端的测试夹具与交互预览使用 `packages/app/test/TargetApp`。生产依赖图不得到达该测试入口或另一端目录，`cargo xtask lint` 的边界检查沿相对导入检查这一约束。

`src/store.ts` 持有共享业务与路由状态，不持有目标 UI refs、焦点队列或弹层。正式页面不建立自己的可写片库缓存。Rust 负责持久化、账号 scope 和云同步；本包不实现云协议或启动第二个 worker。

片库 API：

- `store.library()` 是唯一已提交快照；`entries()`／`resume()` 只读取观看历史，`favorites()` 按收藏时间排序，`isFavorite(drama)` 按精确 series ID 读取。
- `setFavorite(drama, value)` 发送紧凑卡片和明确布尔状态。它与播放 checkpoint、历史管理、收藏管理共用一条注册写队列；提交前不改 membership。`favoriteOperation()` 提供 pending／complete／failed／unresolved 和保留的 desired state，`retryFavorite(id)` 确认原回执后重试相同意图。
- `historyManagement` 保持原 remove／clear／retry；`favoritesManagement` 使用相同操作状态和队列。单项 remove 是取消收藏；clear 仅从此设备移除，两者都不清空观看历史。确认与文案由页面负责。
- `refreshLibraryState()` 只读取片库和账号状态，不触发云写。`library.refetch()` 等待当前写尾，未确认回执期间仅记录待刷新；原操作确认后再读取，避免重放旧 receipt 覆盖新观察。较早 read、background、owner 切换和应用替换均取消旧发布权；回到前台补读，不撤销已接纳写入。
- `refreshAccountLibraryState(shouldRun?)` 从 `/account/state` 原子发布账号、同步状态、游客历史统计和片库，复用账号命令尾及读取屏障。同一 owner／epoch 的观察等待写尾，保留 writer 身份、未确认回执及部分管理结果；读取失败不封锁后续写入。排队、等待写尾和发布时检查页面所有权，较新写入或后台状态撤销旧观察；只有未确认账号命令的权威恢复才重建 writer 代次，不启动云任务。
- `importGuestHistory(abort?)` 排空已有写入后发送当前 owner／epoch 的显式导入命令，返回原始 `GuestHistoryImportResult`。失响应且已成功对账时返回 `undefined`，不依据现有统计重建导入计数；无法确认状态时仍拒绝。失活可阻止未接纳请求，已接纳写入仍须排空／对账。
- `libraryKind` 表达历史／收藏的数据查询语义；移动页签与管理状态归 Mobile presentation。`openLibrary(kind, restore?)` 与 `navigate(section, restore?)` 经目标策略进入对应页面；来源动作由目标登记并转为不透明令牌，store 不保留实际恢复回调。执行仍检查路由实例、账号 scope 与焦点意图。
- 入队保存应用代次、内部 owner 代次及已知 `Account.owner_epoch`。A→B→A 仍是新代次；派发前、延迟会话后和回执发布前校验，重试不借新 epoch 继续旧意图。`transitionOwner` 排空并确认已接纳操作后才原子发布账号和片库。
- 更新使用 `drain()`／`retryFailed()`／`assertSaved()`；关机先由 `beginShutdown` 接纳最终 checkpoint 并封闭新操作，再排空已接纳队列。`drain` 仅证明队列执行结束，调用者若要声明保存成功仍须 `assertSaved()`。

`test/` 是合成边界和宿主回归入口，不是产品入口。纯状态 headless 测试仅证明顺序、身份和错误屏障；三端 check/build、实际宿主、真实数据及云写授权必须另行验证。

详情收藏、片库管理与 AccountLibrary 的业务契约和动效交接见[片库与账号记录](../../docs/FEATURES.md#片库与账号记录)。三端共享已提交 membership、操作队列与身份围栏，页面各自拥有确认、输入、选择、阅读锚点和焦点恢复。

TV 呈现由 shell 中的局部宽度／字号策略驱动；业务组件继续使用现有 controller。`collection-visibility` 允许大于视口的卡片在充分可见时恢复来源，仍受原 focusGuard 约束；管理行的明确详情动作承接返回，静态容器不承接动作焦点。`./testing/episode-grid` 只组合生产选集控件，验证千集浏览、锁定与播放身份边界，不创建媒体会话或观看记录。

两端 `PosterCollection` 的 `layout` 默认为 `grid`；`shelf` 复用同一虚拟列表、作品 ID 与恢复围栏，首页据此展示一页已加载推荐的横向连续行。卡宽按局部可用宽度与密度派生，横向行高度使用公共文字行高，图片仍保持独立尺度。`itemTestIDPrefix` 保留各入口已有自动化身份；来源消失时选择相邻作品，空集合调用 `onEmptyFocus` 返回该页面的真实入口。集合只接收 Drama，演员／剧集混合榜单继续使用既有 `kind:id`。

`collection` 是视口生命周期的身份：新查询／筛选创建新视口，即使作品 ID 重合也从首项开始；同一集合内的分页、重排、减列和详情返回继续使用 ID＋offset，旧集合的异步测量与恢复随其销毁失效。

同行卡片高度不同时，返回先恢复行，再按目标卡片、List 视口及当前滚动位置修正偏移；不能以整行居中代替目标可见。焦点仍须通过原可见范围、集合身份和用户意图检查，不移动外层页面来补偿内层列表。
