# 榜单雷达（后端资料）

> 2026-12-10 按产品决定，榜单雷达已退出产品界面：排行榜只保留红果榜，不再提供来源切换、雷达页面或雷达表。本文件只保留后端 API、缓存与既有验证资料；前端入口已删除。

与官方动态榜单独立的第三方只读快照，依据固定提交 `de9712bf358d` 的 `radar.go`。测试输入与提交都在主项目工作区；不读取旧 worktree 或旧客户端的数据。

## 数据与身份

- 生产只读取 hongguo-radar 的 `ranks_latest.json`／`growth_latest.json`，按固定 ghfast 镜像→raw GitHub 回退。每个响应上限 5 MiB、单次 6 秒，两分支共享 13 秒网络截止时间，锁等待也计入。
- 快照包含综合／真人／AI／漫剧四桶，各自保留 `rank_date`／`prev_rank_date`。增长独立保留 `date`／`prev_date`／`gap`；不会把间隔增量除以 gap，也不会将两分支日期合并成同一天。
- `id` 全程是精确十进制字符串，最多 32 位且不能全零。榜单名次来自来源字段；缺失时不把列表位置伪装成真实名次。快照和增长仅按完全相同 ID 左连接。
- `hot`／`fav`／`d_hot`／`d_fav`／`d7_hot`／`d7_fav` 通过契约输出可选十进制字符串，避免 i64 经 JavaScript Number 舍入。缺失显示 `—`，零和负值分别保留。排序保持相等条目的来源顺序。
- 不输出或保存点赞、watch 标志、评分。表格摘要没有封面或选集；点击按 ID 读取真实详情，核对身份后才导航，不准备媒体、不写历史。

## 缓存与生命周期

缓存文件是本产品私有数据目录的 `radar-v1.json`，与 `guest.sqlite3` 分开。规范化快照和各分支的成功获取时间一起持久化；失败分支继续使用其原日期／时间并标记 stale。没有任何可用分支时明确失败。

缓存有版本、大小与内容校验。损坏或不兼容时保留原文件并报告错误，不自动删除或借旧客户端文件恢复。写入使用同目录私有临时文件和原子替换；失败保留此前文件，`cache_write_failed` 明确表示本次数据未成功保存。

调用者拥有网络任务，取消／会话关闭不留后台抓取。文件系统进入提交后的写入不承诺可撤销；提交顺序必须受同一所有权约束，旧操作不能晚到覆盖更新的数据。13 秒是网络截止时间，不是文件系统硬实时承诺。

## 入口与共享布局

HTTP／native 使用同一 `GET /api/v1/radar`。只接受空查询与无请求体；原生请求带 body 表示写方法，按现有 bridge 契约拒绝。保持既有来源检查、路径长度、请求大小与 no-store。测试构造器只允许显式裸 HTTP loopback IP origin，生产不开放可配置 URL。

后端保留快照／飙升榜、分类／指标／类型筛选及刷新的数据能力；产品界面已不再提供入口，也没有前端 controller 或表格。以下布局、输入、动效和验证记录是移除前的历史资料，不再代表当前产品范围。

移除前的正式入口曾是 `apps/*/App.tsx` → `@hongguo/app` → `src/pages/Rankings.tsx`／`Radar.tsx`，请求经 core-client 进入 Rust；这些前端文件已删除。`package.json` 的 `testing/*` 只显式导出 `test/` 中的状态夹具和验收脚本，不供正式入口加载；宿主验收使用同一生产 App 注入本地 HTTP 样本，组件样例则单独验证 UI 契约，不将样例数据放进产品路由。

移除前，三端使用同一个 RadarTable，内部直接组合官方 DataTable，由官方管理横纵虚拟化、表头、单元格、数值对齐和键盘选择。列内容通过官方列 API 适配：自动列宽计入官方内距，短列保留可读空间，长标题限制宽度并按官方方式截断；不再维护兄弟 Scroll／List、`translateX` 或逐行 Button。业务 wrapper 只保留精确字符串 ID、详情意图和来源恢复；切换集合重挂载，同一集合刷新保留位置，返回通过官方 ref 揭示标题列和对应行并恢复 grid 焦点。来源恢复仍受当前视图、活动页面、组件生命周期和较新输入约束；当前通过与开放失败以 [功能台账](../feature-ledger.md#基础组件还原) 为准。

筛选、日期、加载、错误重试和缓存反馈共用 `radar-controls` 滚动区；过期、增长分支与缓存提示紧凑排列并自动换行。控件区上限为 TV `tvUnit(360)`／桌面 256，并根据页面测得的高度收缩，为正文预留 TV `tvUnit(280)`／桌面 200 及 16 的区间间距，以容纳列导航、表头和至少一条完整行。状态叠加增加滚动内容，不继续侵占正文。

## 动效清单

- 红果榜／榜单雷达及快照／增长切换复用共享 Tabs，筛选复用公共选项控件；hover、pressed、selected 使用现有 fast 反馈，减少动态时即时反馈。焦点与筛选值分别拥有身份。
- 首次可用表格使用 `ContentArrival`；刷新保留已有行和来源位置，数值、日期、等待及独立分支错误在原处更新，不重播全部行进入。不自动排序时滚动或抢回焦点。
- 读取真实详情期间保留所选行与原标题，在标题后附读取状态，错误与重试在表格附近反馈；确认成功才导航。返回按精确 ID 恢复表格位置和 grid 焦点，较新用户输入取消迟到恢复；reveal 遵守减少动态设置。
- 不新增弹层、装饰动效或声音。浅深、TV 大字、键盘／DPAD、减少动态与来源返回分别验收；截图不作为逐帧动效或读屏通过证据。
- 雷达控件带位于表格上方，由来源／日期 meta、刷新、视图 Tabs、筛选与列导航组成；不为控件区单独限高，表格按剩余高度伸展。过期、增长分支、缓存提示与错误重试合并为紧凑可换行状态行，在原处即时更新，不扩张控件带挤压正文，也不新增滚动或布局动效。
- 移除前，三端复用同一个 RadarTable：表头与数据行共用同一组列宽，表头 hairline、无卡片容器、行间 hairline。桌面列宽固定，列导航 ‹ › 或横向滚轮移动同一列窗口；TV 按视口分配列宽、不横向滚动，整行是一个焦点动作（保留标题作为可访问名称），DPAD 只上下移动行。List 保持独立可测量视口，来源恢复按精确 ID 与标题；该结构仍须经最终宿主矩阵验收。

## 当前验证边界

- `cargo test --workspace radar`：27 项通过，分别为 core 19、HTTP 3、native 4、web-api 真实进程 1；默认忽略需要显式联网的来源 probe。日志：`artifacts/radar-ui/logs/rust-radar-final.log`。
- `cargo clippy --workspace --all-targets -- -D warnings` 与 `pnpm codegen:check` 已通过。日志：`artifacts/radar-ui/logs/clippy-final.log`、`codegen-check-final.log`。
- 固定生产来源的显式只读 probe 通过，见 `artifacts/radar-ui/logs/core-live-probe.log`：四个榜单桶各 100 项，榜单日期 2026-11-14／前期 2026-11-13；增长 760 项，日期亦为 2026-11-14／2026-11-13。两分支均非 stale，缓存写入成功且可重新打开。该时点聚合结果只证明服务读取与缓存，不证明持续可用或 App 详情、输入与返回链路。
- 新数值列宽下，Web 与 macOS 真实 HTTP 宿主各 4／4，覆盖 1180×780／1440×1000 浅深；macOS 以 `--foreground` 运行。日志：`web-host-width-final.log`、`macos-host-width-final.log`，均位于 `artifacts/radar-ui/logs/`。覆盖精确详情身份、迟到拒绝、分支缓存／重试、列切换及较后来源返回。
- 历史记录：`table-three-targets-current.log` 中三端独立 RadarTable check、build 与每端 3／3 测试通过；这是数值列宽修复前的结果，不能当作新列宽最终验证。`ui-three-targets-current.log` 的公共 UI check／test 三端各 16／16，包含当前 Button `labelLines`；`prototype-current.log` 的原型 28／28 通过。
- TV 基线在 API34 独立宿主浅色 1.0／深色 1.0／深色 1.3 各 48 项通过，证据 `artifacts/rankings-ui/android-real-adapter/2026-11-15T00-48-36-570Z/`；官方榜身份回归同三档各 21 项通过，证据 `2026-11-15T00-51-02-363Z/`。新列宽最终 TV 全组也已通过，同三档各 48 项，日志 `tv-all-width-final.log`，证据 `2026-11-15T01-02-08-666Z/`。最终 `restoration.json` 三组 passed／nativePassed 均为 true、11 项 cleanup 成功、errors 为空，生产 APK 路径／SHA、字号、主题、前台和 reverse 前后相同，独立验收包已卸载。

独立视觉复核实际查看 TV 浅色的快照、缓存、身份错误、末列、较后行来源／返回、增长和刷新错误 8 张，以及深色／大字号各缓存、末列、返回 3 张，共 14 张；这些图属于列宽修复前源码。新列宽桌面另看 1180×780 浅色快照、标题 hover、末列、stale 与较后行返回 5 张：完整 i64 已单行，数值对齐、状态换行和完整行可读性可接受。顶层雷达 Tab 的 hover 背景仍有覆盖选中下划线的轻微视觉发现，选中文字继续可读；未将全部 finishing 项记为通过。

最终完整 `pnpm verify` 已通过：工程工具 37／37、Rust 224／224（默认跳过显式联网 probe）、Web 126／126、Desktop／TV 各 128／128，并含三端正式入口 check／build 和新列宽表格各 3 项回归。独立表格 preview 又完成三端最终 build；严格 OpenSpec 校验通过，日志见 `verify-final.log`、`table-build-warning-final.log`、`openspec-final.log`。609 个主仓源码／契约／测试输入的摘要见 `artifacts/radar-ui/source-manifest.json`，最终 TV 输入哈希与主仓逐项一致。

最终列宽另独立复核 8 张 TV／macOS／Web 关键图，确认状态、完整数值、较后长标题与焦点外圈可读。两端 mixed headless runner 的 warning 已以 `-v` 展开，均为 macOS linker 的 `__eh_frame` 超过 compact unwind 编码上限提示；不是零警告构建，不修改 NSH 或放宽门禁。截图不证明全部动效／减少动态、连续 hover／pressed、完整横向滚轮行为或读屏；物理观看距离按平台限制记录。本批宿主与合成 HTTP 也不代表媒体、正式安装包或发行通过。最终实际范围见 feature-ledger.md。
