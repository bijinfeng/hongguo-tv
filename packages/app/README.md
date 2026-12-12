# Shared application

生产入口分别导入 `@hongguo/app/desktop` 或 `@hongguo/app/tv` 的 `App`／`NativeApp`，不再传 `target`。根出口只提供中性类型与诊断 API，不重导出两端页面。`src/shared/AppRoot.tsx` 每次挂载创建一个 store 与更新控制器；`src/NativeApp.tsx` 负责 Core 生命周期，通过注入的 renderer 挂载目标 App，不反向导入目标端。两端 `Pages.tsx` 各自映射全部路由，`src/shell/Pages.tsx` 只保留导航栈、页面存活与可见性。

导航与更新呈现由 `AppRoot` 注入的 `TargetPolicy` 决定：`src/navigation-policy.ts` 定义中性的 `BackContext`、`BackDecision`、`resolveBackPreflight` 与共享的兼容工厂，`desktop/navigation.ts`／`tv/navigation.ts` 各自导出生产策略。日历局部返回、播放器回退和 NavStack 弹栈仍由 store 先处理；策略读取 `searchSource`、`personalReturn`、`libraryKind` 等 getter，不在组件创建时快照。`createStore(target, subscribePlayerCommands?, subscribeFocus?, policy?)` 的前三个参数保持兼容，更新入口由 `updatePresentation` 决定就地弹窗或路由到设置；创建生产策略的代码只允许位于 `desktop/`／`tv/`，shared 只消费接口。

页面业务与端型编排继续增量拆分。`src/store.ts`、领域状态、动作契约和请求生命周期保持共享；Desktop 页面编排放入 `src/desktop/`，TV 页面编排放入 `src/tv/`，未迁移的 `src/pages/`／`src/shell/` 混合文件按共享影响处理。来源恢复、稳定 testID、业务身份和 owner／epoch 规则不能在目标页面复制。窗口控制由 Desktop 播放页注入，共享播放器不导入窗口宿主 API；媒体准备租约、进度/观看统计和媒体视图分别归 `pages/player/media-session.ts`、`statistics.ts`、`media.tsx`，两端 `Player.tsx` 注入 `PlayerViewLayout`，共享播放页不接收端型字符串。

设置与账号页按目标拆分页面与输入：`desktop/Settings.tsx`／`tv/Settings.tsx` 分别拥有 tab 或 rail、滚动与焦点区域；各端的 `settings/` 选择主题、倍速、诊断和更新编辑器，`pages/settings/content.tsx` 仅共享面板元数据、选项、公共分区与 renderer 契约，不反向导入目标端。设置保存仍由同一个 settings owner 负责。

`desktop/Account.tsx`／`tv/Account.tsx` 分别拥有两栏或纵向布局，各自的 `account/LoginDialog.tsx` 决定登录方式切换、地区选择、初始焦点和编辑激活。`pages/account/login-parts.tsx` 共享对话框语义、受控字段和状态展示，不读端型；登录尝试仍由 `account-state.ts` 拥有，页面生命周期与返回焦点归 `pages/account/page-state.ts`。拆分视图不能复制登录轮询、验证码节流、账号隔离或持久状态。

海报页与集合按端拆分：`desktop/PosterPage.tsx`／`desktop/PosterCollection.tsx` 拥有页面滚动与网格，`tv/PosterPage.tsx`／`tv/PosterCollection.tsx` 拥有 bounded lane 与遥控光标；`pages/Search.tsx`／`pages/Discover.tsx` 只保留结果接线与共享模型，由目标页注入集合视图。日历与榜单的滚动框架、卡片或行几何也由两端注入，共享页面不再读取端型；旧 `shell/PageScroll.tsx` 已退役。

固定目标的 Web 验收入口使用同一端型出口；只有需要运行时切换两端的测试夹具与交互预览使用 `@hongguo/app/testing/app`。生产依赖图不得到达该测试入口或另一端目录，`tooling/test/app-entries.test.mjs` 沿相对导入与 workspace exports 检查这一约束。

`src/store.ts` 持有三端共享页面状态；正式页面只调用 store，不建立自己的可写片库缓存。Rust 负责持久化、账号 scope 和云同步；本包不实现云协议或启动第二个 worker。

片库 API：

- `store.library()` 是唯一已提交快照；`entries()`／`resume()` 只读取观看历史，`favorites()` 按收藏时间排序，`isFavorite(drama)` 按精确 series ID 读取。
- `setFavorite(drama, value)` 发送紧凑卡片和明确布尔状态。它与播放 checkpoint、历史管理、收藏管理共用一条注册写队列；提交前不改 membership。`favoriteOperation()` 提供 pending／complete／failed／unresolved 和保留的 desired state，`retryFavorite(id)` 确认原回执后重试相同意图。
- `historyManagement` 保持原 remove／clear／retry；`favoritesManagement` 使用相同操作状态和队列。单项 remove 是取消收藏；clear 仅从此设备移除，两者都不清空观看历史。确认与文案由页面负责。
- `refreshLibraryState()` 只读取片库和账号状态，不触发云写。`library.refetch()` 等待当前写尾，未确认回执期间仅记录待刷新；原操作确认后再读取，避免重放旧 receipt 覆盖新观察。较早 read、background、owner 切换和应用替换均取消旧发布权；回到前台补读，不撤销已接纳写入。
- `refreshAccountLibraryState(shouldRun?)` 从 `/account/state` 原子发布账号、同步状态、游客历史统计和片库，复用账号命令尾及读取屏障。同一 owner／epoch 的观察等待写尾，保留 writer 身份、未确认回执及部分管理结果；读取失败不封锁后续写入。排队、等待写尾和发布时检查页面所有权，较新写入或后台状态撤销旧观察；只有未确认账号命令的权威恢复才重建 writer 代次，不启动云任务。
- `importGuestHistory()` 排空已有写入后发送当前 owner／epoch 的显式导入命令，返回原始 `GuestHistoryImportResult`。失响应且已成功对账时返回 `undefined`，不依据现有统计重建导入计数；无法确认状态时仍拒绝。
- `libraryKind` 只保存历史／收藏的页面选择，默认 `history`；`openLibrary(kind, returnToMine?)` 切换该选择后进入共享片库页面，不复制持久数据。TV 的个人页面可用 `navigate(section, returnToMine?)` 登记“我的”入口；返回回调归 store，与详情卡片的同层来源分开，切换主入口时清除，执行仍受原焦点意图保护。
- 入队保存应用代次、内部 owner 代次及已知 `Account.owner_epoch`。A→B→A 仍是新代次；派发前、延迟会话后和回执发布前校验，重试不借新 epoch 继续旧意图。`transitionOwner` 排空并确认已接纳操作后才原子发布账号和片库。
- 更新使用 `drain()`／`retryFailed()`／`assertSaved()`；关机先由 `beginShutdown` 接纳最终 checkpoint 并封闭新操作，再排空已接纳队列。`drain` 仅证明队列执行结束，调用者若要声明保存成功仍须 `assertSaved()`。

`test/` 是合成边界和宿主回归入口，不是产品入口。Node 队列测试使用最小信号端口，仅证明顺序、身份和错误屏障；三端 check/build、实际宿主、真实数据及云写授权必须另行验证。

详情收藏、共享片库 Tabs／管理与 AccountLibrary 的公共组件和动效交接见[片库与账号记录](../../docs/FEATURES.md#片库与账号记录)。两端共用状态与交互，页面只持有确认、选择和阅读锚点，不复制片库 membership。

TV 呈现由 shell 中的局部宽度／字号策略驱动；业务组件继续使用现有 controller。`collection-visibility` 允许大于视口的卡片在充分可见时恢复来源，仍受原 focusGuard 约束；管理行的明确详情动作承接返回，静态容器不承接动作焦点。`./testing/episode-grid` 只组合生产选集控件，验证千集浏览、锁定与播放身份边界，不创建媒体会话或观看记录。

两端 `PosterCollection` 的 `layout` 默认为 `grid`；`shelf` 复用同一虚拟列表、作品 ID 与恢复围栏，首页据此展示一页已加载推荐的横向连续行。卡宽按局部可用宽度与密度派生，横向行高度使用公共文字行高，图片仍保持独立尺度。`itemTestIDPrefix` 保留各入口已有自动化身份；来源消失时选择相邻作品，空集合调用 `onEmptyFocus` 返回该页面的真实入口。集合只接收 Drama，演员／剧集混合榜单继续使用既有 `kind:id`。

`collection` 是视口生命周期的身份：新查询／筛选创建新视口，即使作品 ID 重合也从首项开始；同一集合内的分页、重排、减列和详情返回继续使用 ID＋offset，旧集合的异步测量与恢复随其销毁失效。

同行卡片高度不同时，返回先恢复行，再按目标卡片、List 视口及当前滚动位置修正偏移；不能以整行居中代替目标可见。焦点仍须通过原可见范围、集合身份和用户意图检查，不移动外层页面来补偿内层列表。
