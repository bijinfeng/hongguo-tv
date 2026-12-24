# 已归档未完成任务逐项复核

2026-12-23，在原 dartfish 独立工作区继续复核。HEAD 为 `d28832ad1267918c8aefe09e02f153e0ac8fae6d`，分支 `bijinfeng/chore-archive-openspec-changes`；启动时保留上一轮全部未提交归档成果，未修改业务代码、触发 CI 或部署，也未执行真实账号写入或媒体处理。逐级 AGENTS、RTK 和文档规则与上轮一致，本次相关目录没有更深 AGENTS。

## 最终纠正与第三轮历史结论

2026-12-24按用户纠正撤回官网纯文字降级及禁图标检查，恢复原页头、页脚和favicon；README保留原居中图标，仅修引用。官网0.3恢复未勾选，最终主范围 **173/194、21项未完成**（官网49/55），历史仍113/118。以下第三轮完成0.3的结论仅是已撤回分支的历史，不再算最终成果；不因恢复现有品牌推断法律授权或发布。最新源码与验证见[交付记录](./2026-12-24-pr-delivery.md)。

2026-12-23 第三轮按用户“能完成的都完成”授权实施与验证，结果详见[实施与验证报告](./2026-12-23-task-completion.md)。本轮完成官网 **0.3** 的未授权降级分支：品牌授权仍未确认，但生产构建和本地预览只发布文字字标，产物回归检查禁止待授权图标与旧引用；这是实现完成，不是确认授权或线上发布。第二轮所列主范围其他任务没有被改写成完成。

主范围当前为 **174/194（20 项保留未完成）**；本轮前为 173/194（21 项）。其中第二轮分类的 18 项验收／发布缺证和 2 项证据不足仍开放；本轮逐项记录实际检查、失败或未执行的具体条件，不洗成最终通过。另两个历史归档的 5 项仍不属本轮，不变。以下为第二轮清理后的历史基线与证据索引，不再代表最新任务勾选。

后续[独立审查反馈复验](./2026-12-23-review-followup.md)修复根README失效图片，补入独立官网0.3验收及既有Escape焦点P2边界；核实原始账号授权与当前服务，指定预约真实添加/取消均confirmed且现场恢复，并补账号防御性111项、三端check/build和quick166项。此为辅助证据增量，非额外整项完成；完整verify的环境失败、未执行阶段及独立全面审查仍如实开放，20项计数不变，不能再概括为“没有账号授权”或“均绝对不能做”。

## 第二轮结论与计数（历史基线）

分类按每个原始任务的主要未闭合责任计数；同一任务中已经完成的实现与仍缺的验收分别说明，不把实现存在当作真实流程通过。

| 范围 | 原始未完成数 | A 过时／被替代，整项移除 | B 已有充分完成证据，补记完成 | C 仍缺实现 | D 已有实现但验收／发布验证缺证 | E 证据不足暂不能判定 | 当前保留未完成 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 本次 9 个归档 | 23 | 1 | 1 | 1 | 18 | 2 | 21 |
| 另 2 个历史归档 | 5 | 0 | 0 | 1 | 4 | 0 | 5 |

- 整项移除：desktop-window-chrome **5.4**，平台原生控件约束已有现行规范与代码负责，真实验收与 **4.4** 重复；不记作完成。
- 补记完成：add-official-website **8.2**，既有 Pages 发布、线上无状态入口、旧路由 404、四平台下载链接与状态服务存活均有直接证据；本轮没有发布。
- 局部去掉过时动作：desktop-window-chrome **6.2** 去除等待已发布 API、重做已完成迁移、删除后来恢复的 1 point 边界等旧步骤，保留真实指针缩放检查；library-sync **7.3** 将已退役的 pnpm 产品命令替换为现行 cargo xtask，保留独立审查／冻结验证；website **7.3** 将过期 staging 指代改为当前部署，保留完整 24h 观察。
- 主范围当前完成统计为 **173/194**：上一轮 **172/195**，减去 1 项取消、补记 1 项完成；没有声称所有任务状态原样未变。历史范围仍为 remove-node-toolchain **36/40**、add-pluggable-content-providers **77/78**。
- 第二轮当时真正缺实现：主范围 1 项是未确认授权时的官网纯文字字标降级（第三轮已按降级分支完成）；历史范围 1 项是包装器的 macOS 握手／PID／超时专项集成回归，不属本轮。

## 证据索引与适用限制

以下均在本轮读取过当前源码或原始证据。测试文件证明有相应回归，不表示本轮重新执行测试。历史运行的 `2d3c73e60 + dirty` 不冒充当前 `d28832ad1` 的冻结版验收。

- **E1 窗口**：[DesktopShell](../../../packages/app/src/desktop/DesktopShell.tsx) 的 `controls: 'app'` 分支保留 GTK frame、只在 Linux／Web 画非交互边界；[TitleBar](../../../packages/app/src/desktop/TitleBar.tsx) 只对 Linux／Web 自绘按钮。[topbar 回归](../../../packages/app/test/topbar.tsx) 的 Linux 测试断言有边界、无 resize targets。[现行窗口规范](../../specs/desktop-window-chrome/spec.md) 保留 macOS／Windows 原生控件与系统缩放；[台账桌面 native](../../../docs/feature-ledger.md#桌面-native) 明确 CSD 外框／真实指针等未验限制。6.2 原有 12-17／12-22 追加记录与当前实现一致，不能重做旧无边框方案。
- **E2 原生入口**：[apps/desktop/App.tsx](../../../apps/desktop/App.tsx) 经 `NativeApp` 的 `openCore` 调用 `NativeCore.open()`；[nsh.json](../../../apps/desktop/nsh.json) 使用 native Rust；[native-core-session](../../specs/native-core-session/spec.md) 要求独立宿主流程。主仓库忽略证据 `artifacts/real-account/MacNativeFlow.test.tsx` 只用 **1440×1000、light**，没有播放；它打开 RealAccountEntry，不能证明包内 native mixed 播放／Select 的双尺寸双主题验收。
- **E3 TV 与宿主证据**：[TvShell](../../../packages/app/src/tv/TvShell.tsx)、[TvHeader](../../../packages/app/src/tv/TvHeader.tsx)、[TV 规范](../../specs/tv-adaptive-presentation/spec.md) 与[当前 TV 设计验证契约](../../../docs/design/tv-redesign.md#验证) 均仍存在。主仓库 `artifacts/playback/native-business-tv/providers-manifest.json` 的来源是 `2d3c73e60 + dirty`、API34 arm64 AVD、native debug APK；记录 Xifan／Hema 的 providers 25 项、重启续播 16 项通过，明确没有账号写入，红果 `play/info` 失败，不能代表 release APK／物理电视。原设计仍要求同数据对照，未发现撤销这项退出条件的依据，因此没有仅凭原型目录消失删除 TV 5.5。物理电视／硬解／4K 按项目规则记录平台限制，不新增为本轮 MVP 前置要求。
- **E4 真实账号范围**：主仓库忽略证据 `artifacts/real-account/manifest.json`，来源 `2d3c73e60 + dirty`。实际包含 Web 收藏取消／恢复、本机清空后拉取不复活、预约添加／重启／取消、追更添加／重启／取消、退出／凭证恢复，以及后来追加的 macOS 单尺寸 light 浏览阶段。manifest 的早期“Desktop 未运行”限制与后加阶段并存，本轮按阶段脚本判断覆盖，不把整个 manifest 当作全宿主通过。它明确没有游客导入／再导入、Android TV 已登录宿主、跨设备冲突和失败演练；macOS 脚本也没有复制 Web 的云写矩阵。原始账号数据和凭据未读取或复制。
- **E5 历史／收藏**：[History 页面状态](../../../packages/app/src/pages/History.tsx) 的 `createHistoryPageState` 接 store 的 history／favorites management，进入共享列表与 owner-aware 焦点恢复；[history-management 回归](../../../packages/app/test/history-management.tsx) 覆盖选择、取消、部分完成、pending 与新焦点意图。Rust [library_favorites 回归](../../../crates/library/tests/library_favorites.rs) 覆盖持久化、历史独立、丢回执与 owner。台账[历史、续播与观看统计](../../../docs/feature-ledger.md#历史续播与观看统计) 有 Web 真播放／API 重启的完整历史操作，但不覆盖两端原生长列表全部边界。
- **E6 导入／同步／登录**：[AccountLibrary](../../../packages/app/src/AccountLibrary.tsx) 的 `runSync`／`runImport` 经 [store](../../../packages/app/src/store.ts) 的 accountCommand／importGuestHistory 到 [AccountService::command](../../../crates/provider-hongguo/src/account/service.rs) 与 [LibraryStore::import_guest_history](../../../crates/library/src/guest_import.rs)；后者原子提交 progress、outbox 与 watermark。[同步回归](../../../crates/provider-hongguo/src/account/sync/tests.rs) 包含 `import_is_explicit_idempotent_scope_bound_and_logout_restores_guest`、响应丢失／部分导入、取消及 owner 切换。正式页使用[共享账号页](../../../packages/app/src/pages/settings/account.tsx)，相关[账号 UI 回归](../../../packages/app/test/account.tsx)存在；E4 和台账仍明确手机验证／真实导入／跨设备未验，不能判为缺整套实现或已完成全部验收。
- **E7 追更／预约**：[Following](../../../packages/app/src/pages/Following.tsx)／[Reservations](../../../packages/app/src/pages/Reservations.tsx) 经 store 的 scope 状态进入 core-client 与 provider-hongguo 的 [follow_snapshot／set_follow](../../../crates/provider-hongguo/src/account/follow.rs)、[reservation_snapshot／set_reservation](../../../crates/provider-hongguo/src/account/reservation.rs)。列表共享 `createPersonalPageFocus`／`createPersonalList`；[following 回归](../../../packages/app/test/following.tsx)、[reservations 回归](../../../packages/app/test/reservations.tsx) 有合成账号、取消确认、返回／删除焦点与错误边界。E4 的真实写入仅覆盖上述特定流程，没有完整 TV 已登录／季入口／失败恢复矩阵。
- **E8 提醒**：[Notifications 页面](../../../packages/app/src/pages/Notifications.tsx)→[createNotificationsState](../../../packages/app/src/notifications-state.ts)→store request→[notification_snapshot／mark_notifications_read](../../../crates/provider-hongguo/src/account/notifications.rs)。Rust 从完整追更／预约快照生成事件，首轮只建立 baseline；[notifications-state 回归](../../../packages/app/test/notifications-state.tsx) 覆盖 single/all read、unknown、owner、后台与 stale。E4 并没有真实上新事件→已读→重启链路，不能拿真实追更“添加”代替真实更新通知。
- **E9 品牌与法律**：[PRODUCT 尚待确定](../../../docs/PRODUCT.md#尚待确定) 仍声明最终品牌资产未确认；[SiteLayout](../../../apps/site/src/layouts/SiteLayout.astro) 无条件输出 favicon、页头和页脚 `brand/app-icon.png`，没有纯文字构建分支；[official-site](../../specs/official-site/spec.md) 明确未授权时只用文字字标。因此 0.3 不仅缺授权记录，还确实缺约定的降级实现。线上有独立客户端声明及 LICENSE／THIRD_PARTY_NOTICES 链接，不等于图标来源／授权已确认，也不能从仓库 MIT 自动推定上游品牌权利。
- **E10 官网实际发布**：[Site workflow](../../../.github/workflows/site.yml) run [51247654090](https://github.com/bijinfeng/hongguo-tv/actions/runs/51247654090)，源码 `d25e7a1ab7f5d7e72cf8f5de04acd440a214672e`，build 与 deploy 均 success。本轮实际 GET 官网首页与 `/download/`，均可读且没有状态链接／origin；旧 `/status/` 为 **404**。HTML 实际锚点指向 `v0.1.16`，macOS、Windows setup／zip、Linux、TV 的 **5 个**下载 HEAD 均 **200**。运维服务公开 `/readyz` **200**，根路径 **303 /login**。只证明既有部署与链接，不证明包的安装／播放、图标授权或连续观察。原始页面、headers、链接检查 JSON 位于本工作区 `artifacts/openspec-task-review-2026-12-23/`。
- **E11 运维与告警**：[status README](../../../services/status/README.md)、[parse_alert_config](../../../services/status/src/main.rs)、[alerts::deliver／claim](../../../services/status/src/alerts.rs) 支持可选通道、去重与失败记录；未配置时告警关闭，不能从代码存在推断 VPS 已选定通道／接收人。台账有每日备份、独立恢复、停服 502／恢复 200；仍无完整上游阻断告警演练、部署后 24h 原始观测和 p95 校准。本轮没有访问受保护运维 API、读取服务器秘密、发告警或停止服务。
- **E12 包装器与进程**：[live-browser-wrapper](../../../tooling/xtask/src/bin/live-browser-wrapper.rs) 实现 lsof、nonce／ACK、deadline 与 `CommandExt::exec`；[live/discovery](../../../tooling/xtask/src/live/discovery.rs)／[live/history](../../../tooling/xtask/src/live/history.rs) 还验证 request PID 等于 NSH child PID；[process](../../../tooling/xtask/src/process.rs) 有进程组、取消及 500ms 升级逻辑和通用超时／子孙进程测试；[live](../../../tooling/xtask/src/live.rs) 有清理阶段／真实进程组测试。但包装器测试仅见 `listener_parser_requires_one_exact_loopback_port`，未找到任务要求的 macOS 包装器完整握手、exec 后 PID、超时／错误 ACK 端到端集成断言。故历史 4.2 尚缺专项测试实现，不是整套 Rust 迁移没做。
- **E13 编排与当前 CI**：[dev](../../../tooling/xtask/src/dev.rs) 的 native_dev 选择包内 Rust；[hosts](../../../tooling/xtask/src/hosts.rs) 承接 titlebar／smoke 等；[tv/business](../../../tooling/xtask/src/tv/business.rs) 使用 rusqlite 读取宿主快照；[tv](../../../tooling/xtask/src/tv.rs) 有设备字号恢复测试。旧 Node 产品命令已被 `af495044b` 的 cargo xtask 迁移和[现行工程规范](../../../docs/ENGINEERING.md)替代。GitHub [当前 d28832ad1 CI](https://github.com/bijinfeng/hongguo-tv/actions/runs/51274667330) 的 status-web、checks、workspace、android、ui、三个 desktop entry 及 security 成功，但 macOS rust／titlebar **cancelled**，required 明确 `rust must be success (needed=true), found abandoned`，不是本轮文档改动造成，也不能写成当前全绿。较早 `38e27ede5` CI `51251144348` 成功；没有找到任务 9.2 所需迁移前后同条件耗时对照，通用 CI 成功也不替代 E2／E3 的真实流程。

## 主范围：原 23 项

原文按首轮归档时任务保留；下面分类和动作才是本轮结论。D 项中的物理平台限制不自动变成新产品前置条件，最低验收只要求任务原有的适用宿主与显式边界记录。

| 原 change／任务 | 原文 | 分类 | 当前证据及位置 | 处理、具体缺口、用户影响与最小条件 |
| --- | --- | --- | --- | --- |
| add-official-website 0.3 | 确认应用图标的公开授权；未确认时生产构建只用文字字标，不把 `app-icon.png` 放进站点或社交分享图。 | C 仍缺实现 | E9；PRODUCT 与无条件图标输出直接冲突，授权也未确认。 | 保留未勾选；缺纯文字构建降级，公开站仍输出未确认图标。最小条件是确认可定位授权，或在确认前实现并验证产物不含该图标；本轮不改业务代码。 |
| add-official-website 0.4 | 确认告警通道（飞书／Discord／Slack／通用 webhook）与接收人。 | E 证据不足 | E11；通道代码与可选配置存在，没有实际通道／接收人确认记录。 | 保留；无法判断线上已配置还是关闭，维护者可能收不到告警。最小条件是明确通道、接收人与去敏配置确认；真实投递演练由 7.4 单独验收。 |
| add-official-website 7.3 | VPS staging 连续 24h 真实检查：记录内容/目录/播放/媒体段结果、延迟、字节数、失败类别；不把一次成功写成“所有用户可用”。 | D 验证缺证 | E10、E11；服务已上线，一次 readiness 200 不证明持续 24h。 | 仅将 staging 改为当前部署，保留未勾选；缺连续窗口和失败／延迟原始观测，不能评估稳定性。最小条件为同一部署身份的完整 24h 已有检查记录与缺测说明，不要求本轮新跑。 |
| add-official-website 7.4 | 故障演练：阻断一个上游目标验证事件/告警/恢复；停 VPS 验证 `/readyz` 与 `/status` 不可达；SQLite 恢复演练。 | D 验证缺证 | E11；有停服恢复与 SQLite 恢复台账，缺上游阻断及实际告警链路。 | 保留；故障时是否通知并正确恢复尚未证明。最小条件是在授权演练环境记录一次上游失效→事件／去敏投递→恢复，关联已有停服和恢复证据；不重做已证明部分。 |
| add-official-website 8.1 | 确认 VPS 地区/域名、证书、品牌授权、免责声明、LICENSE／THIRD_PARTY_NOTICES。 | E 证据不足 | E9、E10、E11；HTTPS、声明与许可证入口可见，品牌授权及完整来源核对无证明，配置地区不从出口猜测。 | 保留；不能确认整项法律／部署材料均已核对。最小条件是补齐地区来源、品牌授权／降级决策及 notice 核对记录；与 0.3 共用授权依据，不以一次发布代替。 |
| add-official-website 8.2 | 分别部署 Pages 与状态服务：状态服务已部署并验收；官网新版本仍需作者授权后提交、发布，并检查首页、下载、无状态入口和四个下载链接。 | B 已完成漏更新 | E10；既有 Site 成功部署与本轮线上直接请求闭合整项。 | 补记 `[x]`，将已过期“仍需发布”改为已部署行为，并附精确 workflow／源码／HTTP 证据；无新发布，无品牌／安装／播放验收外推。 |
| add-official-website 8.3 | 观察首个 24h 的误报率和延迟分布，按 p95 校准阈值；把校准值、VPS 地区和解码未验证写进功能台账。 | D 验证缺证 | E11；有默认延迟阈值配置与解码限制，没有 p95／误报校准资料。 | 保留；可能误报或漏报，不能以运行天数推定校准完成。最小条件是从 7.3 同一窗口计算误报／p95，记录采用阈值及监控点，不另要求第二个 24h 窗口。 |
| compose-tv-v4-from-shared-components 5.5 | 从正式TV入口以真实数据完成搜索→详情→播放→返回，保存同数据v4／NSH对照及源码／平台／来源记录；相关回归与三端check＋build通过，更新本批台账／验收证据，未通过真实流程则不宣称P4功能验收完成。 | D 验证缺证 | E3；真实第三方源链路已有，但来源是早期 dirty debug 包；原设计对照退出条件仍存在。 | 保留；缺同数据设计对照与可关联的三端冻结 build／回归记录。最小条件是把已有真实链路、实际批准设计对照及对应版本工程结果关联起来，未覆盖红果播放继续如实标注。 |
| compose-tv-v4-from-shared-components 6.3 | 还原我的及历史／收藏页面；真实流程验证账号摘要、四类入口、单条／选择／本机清空、累计统计和收藏写屏障，返回恢复准确集合与目标。 | D 验证缺证 | E3、E4、E5；页面／控制器和 Web 实际历史／收藏已有，TV 账号矩阵缺失。 | 保留；缺 TV 已登录的选择／清空／删除焦点与统计／写屏障集成证据。最小条件为适用 TV 原生宿主的真实记录管理及返回目标，复用已有 Web 证据，失败边界可用显式夹具单列。 |
| compose-tv-v4-from-shared-components 6.4 | 还原追更／预约及对应提醒入口；验证取消确认、pending／失败、删除后的焦点和身份切换隔离，不能用原型本地Set代替已提交状态。 | D 验证缺证 | E4、E7、E8；真实 Web 追更／预约存在，提醒真实事件与 TV 已登录边界没有证据。 | 保留；用户可能在真实 TV 删除／切号后遇到未验证焦点或旧状态。最小条件是原生账号下取消／返回／切号，与真实通知事件分开记录；不把列表添加当通知发生。 |
| compose-tv-v4-from-shared-components 7.1 | 还原账号页并复用现有扫码／短信能力、游客合并、同步和退出；真实可用流程验证成功／取消／失败和返回，不可用能力保留诚实状态，更新账号验收记录。 | D 验证缺证 | E4、E6；登录／导入实现与回归存在，真实退出重登有记录；手机验证、游客显式导入与 TV 完整账号流程缺证。 | 保留；可能在真实手机挑战、导入或取消恢复时出现未验问题。最小条件为已实现且上游可用路径的授权真实流程，无法使用的能力保留诚实失败与具体边界；不新增账号功能。 |
| compose-tv-v4-from-shared-components 8.2 | 完成正式入口的真实数据／真实宿主关键流程与Desktop／Web回归；TV 验收宿主为固定 API34 AVD 模拟器，遥控与系统 IME 由模拟器注入，分别记录该模拟器、macOS 真机、读屏、解码和安装包证据；物理电视、硬解与 4K 按平台限制记录，未验证项保持开放，不以headless或fixture通过替代，也不以模拟器结果宣称物理设备通过。 | D 验证缺证 | E2、E3、E4、E13；多次局部通过，当前版本完整宿主／IME／读屏与 release 包证据未关联。 | 保留；完整输入、读屏和安装包体验仍不确定。最小条件是冻结适用版本并整理 API34 AVD／macOS 的关键流程、原生读屏／IME和包来源，缺项逐条保留；物理设备按限制记录，不要求本轮购买设备。 |
| desktop-window-chrome 4.4 | Leave macOS and Windows as implemented-pending-real-acceptance until observed on real machines, recording the specific unverified items: traffic-light vertical centring, caption button hit areas, Snap layout hover, and double-click behaviour. | D 验证缺证 | E1、E13；macOS 有部分真实观察，完整几何／Windows hit area／Snap／双击矩阵仍无对应证据。 | 保留；不把“已记录待验”解释成原生控件已经全部验收。最小条件为适用平台真实窗口观察和命中／系统交互记录；暂不可用平台继续明确待验。 |
| desktop-window-chrome 5.4 | Keep macOS and Windows on the native path (frame kept, controls native), and keep them as implemented-pending-real-acceptance with the same unverified items as 4.4. | A 已被替代／重复 | E1；原生分支由当前代码和主规范固定，未验列表明确引用同一 4.4。 | 从可执行任务清单移除，不勾选；在 archive.md 留取消原因。4.4 继续独立承担真实验收，用户平台功能及验证范围均未删除。 |
| desktop-window-chrome 6.2 | When NSH ships the API proposed in [longbridge/nsh#5412](https://github.com/longbridge/nsh/issues/5412) (currently `titleBar.controls: "system" \| "app"`; use the released name), migrate Linux back to the official frame: set the hidden title bar to app-drawn controls, restore `frame: "default"` (remove the runtime `frame: "none"` / `titleBar.style: "default"` workaround), delete the app-drawn resize handles and the 1 point window edge, and keep the app-drawn buttons. Re-verify on a real Linux host that GTK's CSD shadow, rounded corners and resize borders are back and coexist with the app's buttons; macOS and Windows stay on their native path. | D 验证缺证，含过时子步骤 | E1；迁移源码已完成，边界后来恢复，真实外框指针缩放未验。 | 删过时等待／迁移／删除轮廓动作，保留未勾选的当前 Linux 外框命中与真实指针缩放、阴影／圆角实际表现记录。用户仍可能遇到未经验证的鼠标缩放边界；不恢复旧 handles。 |
| embed-native-core 3.2 | Verify actual Desktop mixed host search/view/restart resume and UI focus/Select behavior in both approved desktop sizes and themes when host access is available; preserve pending A/B checks and do not equate headless with native host. | D 验证缺证 | E2、E4；native 接线存在，macOS 脚本仅 1440 light 且不播放，Web 账号实例不等于独立 native mixed。 | 保留；缺包内 Rust 的搜索→播放→重启续播以及双尺寸／主题 focus／Select。最小条件是独立启动同版本 native entry 完成该链路和矩阵，不要求重复已证实的 Web 账号云写。 |
| migrate-account-follow 5.4 | 在真实宿主按 harness／Desktop native／Android TV 分别检查浅深、键盘／DPAD、长列表／返回／删除焦点、大字／减少动态及清单中的动效；更新当前验收所有者的受影响条目，分别记录未覆盖的读屏／跨设备流程；物理 TV 按平台限制记录，不宣称完整MVP或正式发行通过。 | D 验证缺证 | E4、E7；真实 Web 追更与合成 UI 回归已有，TV 已登录与原生长列表矩阵无证。 | 保留；删除／返回与大字遥控在真实账号下仍可能有宿主差异。最小条件为原生适用宿主的真实追更列表及返回／取消／焦点矩阵，读屏／跨设备未验明确列出。 |
| migrate-account-library-sync 7.2 | 从正式入口用真实观看记录验收拉取、收藏重启、授权双写、取消、本机清空后拉取、显式导入／再导入、失败恢复及退出恢复游客；对照远端读取确认写入结果，保留原始失败。跨设备冲突／平台限制分别记录，不用合成数据计为真实通过；由文档所有者更新单一验收记录和缺口。 | D 验证缺证 | E4、E5、E6；收藏与退出已有真实证据，manifest 明确 guest history 为 0、未执行导入／再导入。 | 保留；真实导入／重试与跨设备冲突体验没有证实。最小条件为明确授权的真实游客记录导入→同步读回→重复导入不复活／不重复及失败恢复；已有成功部分无需重做。 |
| migrate-account-library-sync 7.3 | 独立审查存储／凭据／功能与实际 UI 证据，冻结本批源码后由一人运行完整 pnpm verify；依赖若有变化再跑 pnpm security。整理真实流程、边界回归、工程门禁各自结果及未验项；核对不相关改动未纳入，不擅自提交／推送／发布。 | D 验证缺证，含过时命令 | E4、E6、E13；现行命令是 cargo xtask，独立存储／实际 UI 证据未闭合；当前 required 失败。 | 只替换旧 pnpm 命令，保留未勾选；最小条件为可定位独立审查结论、冻结源码工程结果与真实／合成边界清单。CI 通过不能自动代表凭据审查或真实 UI 通过。 |
| migrate-account-notifications 4.3 | Run formal harness/Desktop/TV real-account acceptance for a real follow or reservation transition, mark-one/all read, restart, and owner isolation; record failures separately and do not substitute fixtures. | D 验证缺证 | E4、E8；真实账号记录没有真实更新事件与已读，只有事件／owner 合成回归。 | 保留；真实未读数、已读持久化与切号仍未证明。最小条件为真实更新或预约上线→通知→单条／全部已读→重启读回→切号隔离，按宿主记录，不能伪造上新。 |
| migrate-account-reservations 4.2 | 正式入口使用本机保留账号与真实数据观察预约列表、日历及季入口、返回和失败恢复，保留去敏证据。 | D 验证缺证 | E4、E7；真实日历添加／重启／取消已见，待上线季入口与完整失败恢复未见。 | 保留；季预约身份与失败后列表返回仍未实测。最小条件是现有真实待上线季／日历入口、列表返回与安全失败恢复；无真实开放目标时记录具体不可验条件。 |
| migrate-account-reservations 4.4 | 在真实宿主检查浅／深色、尺寸／字号、焦点／按键与动效，分别记录 harness、桌面和 TV 的适用结果与限制。 | D 验证缺证 | E3、E4、E7；合成视觉和 Web 账号局部证据，原生 TV 已登录矩阵缺失。 | 保留；大字、按键和焦点在实际宿主可能与 Web 不同。最小条件为真实账号宿主的浅深／字号／DPAD与返回动作记录，其余平台保留边界。 |
| wire-guest-history-management 4.2 | 以正式入口及真实内容实际播放形成的历史／实际持久化主流程为主验收，另以合成数据补边界；在 harness、macOS 和 Android TV 实际宿主完成长列表、管理选择、取消、部分失败重试、离页 pending、清空与完整焦点边界的集成验收；分开记录夹具、真实存储、原生 transport 和宿主证据，更新功能台账、feature ledger 与实施路线的本切片结果及剩余范围；验证不把 E1 等同完整 MVP、C3.2 或正式发行通过；物理 TV 按平台限制记录。 | D 验证缺证 | E3、E5；Web 真播放／重启管理已有，原生两端全部长列表／失败与焦点集成无整体验证。 | 保留；真实删除／清空后的恢复和焦点仍有未验边界。最小条件为适用原生宿主真实播放生成历史→选择／取消／删除／清空→重启，以及显式夹具的部分失败／pending／焦点回归，分别报告。 |

## 历史范围：另 5 项，未计入上述 23 项

| 原 change／任务 | 原文 | 分类 | 当前证据及位置 | 处理、具体缺口、用户影响与最小条件 |
| --- | --- | --- | --- | --- |
| remove-node-toolchain 4.2 | 迁移 `live-browser-wrapper` 与 `process.mjs` 语义到 Rust：保留 `/usr/sbin/lsof` 随机端口发现、request/ACK 握手、`execve(browser, ...)` 保持 NSH 管理的 PID 身份、超时、nonce/ACK 校验与清理；保留进程组管理、取消、SIGTERM 后 500ms SIGKILL、设备配置恢复与并发任务聚合。验证：macOS 集成测试覆盖端口发现、握手、PID 身份与超时清理，Rust 单测覆盖进程组、取消、500ms 升级与设备配置恢复；不得退化为普通子进程。 | C 仍缺专项测试实现 | E12；迁移与通用测试存在，包装器只有 listener parser 测试，未找到要求的完整 macOS 集成断言。 | 历史任务原文和未勾选状态保留；缺测试覆盖会让宿主包装器回归不易被发现。最小条件是补齐并在 macOS 执行真实端口／正确及错误 ACK／exec PID／超时清理的集成回归，关联现有进程组与设备恢复测试；本轮不实现。 |
| remove-node-toolchain 4.4 | 把 `dev`/`api` 与 host/TV 套件编排（titlebar、smoke、emulator、browsing、calendar、rankings、seasons、startup、business、updates、live-*）迁到 xtask；`tv-native-business` 用 workspace 的 `rusqlite` 读取 Android 宿主 SQLite 快照。验证：`cargo xtask dev --target desktop` 能启动真实包内 Rust，macOS titlebar/smoke 与可用的 TV 模拟器套件通过并记录未验平台限制；更新 `docs/development.md` 与 `tooling/README.md`。 | D 验证缺证 | E2、E3、E13；dev／hosts／tv 编排与 rusqlite 存在，当前 titlebar CI 被取消，真实适用套件不齐。 | 保留原状态；不能说编排未迁移，也不能以三端 build 代替 native dev／smoke。最小条件为当前版本真实 native dev 启动和 titlebar／smoke／适用 AVD 套件结果及限制。 |
| remove-node-toolchain 9.2 | 在带 Node 的环境中运行 `cargo xtask verify --all`，确认产品、site 与 status Web 都被显式覆盖；随后在 CI 分支运行完整 workflow（scope、checks、status-web、workspace、entry、titlebar、android、ui、security、extended、发布 dry-run、site），对比迁移前基线的 job 选择与耗时。验证：required gate 通过，产品 job 无 Node/pnpm，site 与 status 独立运行，记录实际耗时差异。 | D 验证缺证 | E13；原任务有本地 verify --all 成功记录，远端多次 CI／发布／site 已运行，但无同条件前后耗时比较，当前 required 失败。 | 保留；工程性能与完整 job 选择尚未闭合。最小条件为可定位的前后 job／时长对照与适用 required 全通过、隔离 Node 例外的证据；本轮不推分支触发 CI。 |
| remove-node-toolchain 9.3 | 按验收要求运行真实入口流程（桌面真实上游与本机数据，TV 模拟器可用时运行），记录源码 SHA、宿主、数据来源、结果与未验限制。验证：核心浏览、播放、续播与账号流程无回归，证据归档到忽略目录并更新功能台账状态。 | D 验证缺证 | E2、E3、E4；迁移后第三方源原生 TV 与 macOS 账号浏览有记录，但独立桌面 native mixed 的播放／续播及完整账号矩阵未覆盖。 | 保留；尚不能保证工程迁移后的所有真实路径无回归。最小条件为同一冻结版本的适用桌面核心链路，关联已有 TV／账号局部证据并列明剩余限制；不以旧 Windows／macOS 安装记录补足业务流程。 |
| add-pluggable-content-providers 12.2 | 在真实红果入口完成单 Provider 回归：搜索→详情→选集→播放→返回→重启续播；记录实际数据、宿主和未验证限制。 | D 实际验证受阻 | E3；真实 manifest 明确红果搜索／详情有结果、play/info 失败，Xifan／Hema 是不同 provider。 | 保留失败边界；用户选择红果源可能无法播放，不能因其他源可播就删除该任务。最小条件是合法可用的真实红果完整链路或后续明确取消该来源的产品决策；本轮不调查媒体保护、不解密或开展密码分析。 |

## 本轮验证与交付边界

本轮仅修改 3 份 tasks.md、受影响的 3 份 archive.md、closeout、本文和功能台账的官网发布事实；主规范、delta、其余历史归档及所有业务代码保持上一轮状态。原始任务文本仍可由本文及原始 Git 基线恢复；取消项没有变成 `[x]`，不承诺用清单清理消除真实验收缺口。

最小校验覆盖 `openspec list --json`、`openspec validate --changes --strict --json`、`--specs --strict --json`、`--archived --strict --json`、diff／未跟踪文件空白检查、相对链接及逐任务标记审计；结果同步到[closeout](./2026-12-23-mvp-closeout.md)。原始 JSON、线上快照和本轮前后文件哈希位于忽略目录 `artifacts/openspec-task-review-2026-12-23/`，历史验收原件仍在主仓库忽略目录，均不冒充已入库交付。

| 检查 | 实际结果与失败归因 |
| --- | --- |
| `openspec list --json` | active 0，全部 9 项归档成果保留。 |
| `openspec validate --changes --strict --json` | 0/0，退出 0。 |
| `openspec validate --specs --strict --json` | 55/56，退出 1；唯一失败仍为原有 continue-watching 正文超过 500 字符，本轮未改任何主规范。 |
| `openspec validate --archived --strict --json` | 36/47，退出 1；11 个归档仍含未完成任务，分别是主范围 9 个归档的 21 项及历史 2 个归档的 5 项，失败反映真实未完成／缺证状态，没有新增格式错误。 |
| `git diff --check` 与文档审计 | 通过；逐字核对报告中 28 条原文，只有 desktop 5.4 被移除、website 8.2 补记完成；其他标记未变，105 个相对文件链接可解析，新旧文件无尾随空白；本轮内容变化恰为声明的 9 份文档，上一轮其他文件哈希不变。 |

主线只包含源码 HEAD `d28832ad1`，不包含本轮或上一轮的未提交文档改动；未暂存、提交、推送、PR、合并或部署。当前未完成项不因已归档而消失，后续验收与产品决策仍按明确授权执行。
