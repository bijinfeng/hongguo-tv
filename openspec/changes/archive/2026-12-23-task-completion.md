# 剩余 21 项实施与验证

2026-12-24官网范围纠正：以下第三轮文字降级、禁图标测试和0.3完成计数均保留为历史，不再作为最终成果。按用户要求已恢复原页头、页脚和favicon，撤回新增限制；0.3原文保留并恢复未勾选，最终主范围 **173/194、21项未完成**、官网 **49/55**，历史仍 **113/118、5项未完成**。恢复既有品牌不代表法律授权确认或部署；README应修失效引用而非删品牌。最终验证与草稿PR状态见[交付记录](./2026-12-24-pr-delivery.md)。

2026-12-24交付补充：本文件保留前轮各阶段原始事实；最新基线同步、公开文档去敏、合成离线测试边界纠正、完整门禁和草稿PR状态见[交付记录](./2026-12-24-pr-delivery.md)。

## 基线与范围

2026-12-23，继续 dartfish 独立工作区。主仓库 `$MAIN_CHECKOUT` 为干净 `master`；本工作区为 `bijinfeng/chore-archive-openspec-changes`，两者 HEAD 均为 `d28832ad1267918c8aefe09e02f153e0ac8fae6d`。本轮开始的 128 个脏路径哈希保存在忽略目录 `artifacts/openspec-completion-2026-12-23/start-files.json`；其中包括前两轮归档、规范同步和清理成果，没有重置这些变更。实际祖先链只有根 AGENTS.md，site、tooling、OpenSpec 下无更深规则；RTK、NSH、OpenSpec apply 规则已核对。已归档任务不再由 active-change CLI 寻址，直接维护原归档的任务文件，不创建重复 change。

范围为[上轮复核](./2026-12-23-task-review.md)保留的主范围 21 项；原始任务全文与 E1–E13 历史证据仍见该报告。历史另 5 项不纳入本轮，也不补勾。实现仅针对确定缺口，不能以自测、fixture、headless 或构建成功代替真实宿主／账号／发布验收。

## 逐项执行清单

这是实施开始时的缺口、可完成路径与依赖；结果在后文记录。官网简称 W，TV compose 简称 T，其余列出 change。

| 原 change／任务 | 具体缺口 | 本轮可完成路径与依赖 |
| --- | --- | --- |
| add-official-website 0.3 | 待授权图标无条件进入公开产物 | 改为文字字标，删除站点公开副本；构建产物回归、类型检查、浏览器检查。无需真人授权即可启用已有降级要求。 |
| add-official-website 0.4 | 告警通道和接收人未确认 | 只读核对现有服务配置记录；需要维护者确认实际通道、接收人，不代替真人选择或外发告警。 |
| add-official-website 7.3 | 同一部署连续 24h 真实检查缺证 | 查已有只读服务历史；不足则交接精确 24h 观察条件，不轮询凑时长，不执行受限媒体处理。 |
| add-official-website 7.4 | 上游故障→事件→实际告警→恢复缺证 | 查已有演练，运行已有本地状态边界测试；生产停服／外发须专门授权和接收人。 |
| add-official-website 8.1 | 地区来源、授权／降级与完整 notices 核对未闭合 | 实施 0.3、核对现有部署与许可证材料；未知来源不猜测，授权不伪造。 |
| add-official-website 8.3 | 误报率、p95 校准记录缺失 | 复用 7.3 同一完整窗口计算；依赖实际观测和故障真值，不能用默认阈值冒充。 |
| compose-tv-v4-from-shared-components 5.5 | 正式入口真实数据、同数据设计对照、冻结工程记录 | 检查既有 API34 AVD，尝试当前 native 构建／检查；设计批准及未覆盖服务仍需独立交接。 |
| compose-tv-v4-from-shared-components 6.3 | TV 已登录历史／收藏管理及焦点矩阵 | 现有本地专用测试覆盖边界，尝试可用原生宿主；真实账号写入范围未明确则保留。 |
| compose-tv-v4-from-shared-components 6.4 | TV 已登录追更／预约／通知和身份隔离 | 验证现有隔离回归；真实通知事件和账号变更需要授权专用账号，不能用本地 Set 代替。 |
| compose-tv-v4-from-shared-components 7.1 | TV 手机挑战、导入／同步与取消失败缺证 | 只验证可逆游客入口与已有本地边界；真实短信、云导入写入不能擅做。 |
| compose-tv-v4-from-shared-components 8.2 | API34／macOS 完整输入、读屏、包来源未绑定 | 核实设备与窗口可用性、执行现有适用门禁；不把模拟器称为物理电视，不以 headless 代替读屏。 |
| desktop-window-chrome 4.4 | macOS／Windows 真实几何、命中、Snap／双击 | 可用 macOS 运行现有 titlebar；Windows 依赖真实机器与会话，继续单列。 |
| desktop-window-chrome 6.2 | Linux GTK frame 外沿实际指针缩放缺证 | 本机 macOS 不能替代 Linux；查现有结果并交接 Linux 指针验收。 |
| embed-native-core 3.2 | 独立 Desktop native 混合入口完整播放／续播矩阵 | 尝试构建／启动真正 Desktop，专用本地数据；只用合法直接媒体，不进行保护绕过。 |
| migrate-account-follow 5.4 | 原生真实账号列表、焦点、主题／输入矩阵 | 本地现有回归可运行；完整关闭依赖已授权专用账号和可交互宿主。 |
| migrate-account-library-sync 7.2 | 真实游客导入、重复导入、失败／云确认缺证 | 运行隔离存储／同步既有回归；云写入需明确专用账号及数据范围。 |
| migrate-account-library-sync 7.3 | 独立代码／交互验收和冻结门禁缺证 | 本轮交付可审查 diff、命令与证据；不能把实施者自测补记为独立审查。 |
| migrate-account-notifications 4.3 | 真实更新／上线→提醒→已读→重启→owner 缺证 | 本地状态回归可跑；真实事件与账号已读写入需授权环境。 |
| migrate-account-reservations 4.2 | 真实季度／列表／日历与取消失败缺证 | 安全浏览和本地失败回归；真实预约写入需要明确授权专用数据。 |
| migrate-account-reservations 4.4 | 原生主题／输入／视觉矩阵缺证 | 检查可用原生宿主并运行现有适用检查；不以静态布局替代真人读屏。 |
| wire-guest-history-management 4.2 | 真播放生成历史、长列表管理／重启／失败缺证 | 真 Desktop 与独立数据目录可用时验收；本地边界测试单列，不注入假播放记录冒充真实来源。 |

## 最终结果

- 本轮开始 21 项：**完成 1 项，保留 20 项**。主范围由 173/194 变为 **174/194**；其中 add-official-website 为 50/55，其他 8 个归档计数未变。
- 完成的 1 项是官网 0.3 的明确降级分支，不是品牌授权确认。未实现新的产品能力，也未通过自测替代任何一项真实宿主／真实账号／发布验收。
- 另 2 个历史归档的 5 项不在本轮范围，仍为 113/118；本轮没有变更其文件。

独立功能验收随后确认 0.3 的纯文字降级分支可关闭，未扩大到其他20项。验收者隔离构建并以真实 Orca Chromium 检查，站点23个输入聚合 SHA256 `1deb891d0ae8d5ef341c2f24ab7918b0f565621178c32f200f170452443f670a`，9个产物聚合 `ea8e70af99900902c3f88012cfaa547d9ded5da21f0f5b54422af9b28d7f93c3`；报告与去敏证据在 `/tmp/dartfish-acceptance.7Jplil/REPORT.md`，由领队接收。Astro check 12文件0问题、既有测试4项、子路径3HTML及产物测试1项通过。独立验收没有修改源码或任务状态，本复验轮也未修改站点输入。

独立验收发现 **P2既有菜单焦点缺陷**：390宽菜单打开→Tab到菜单链接→Escape，菜单关闭但 `activeElement=BODY`，未回菜单按钮。`SiteLayout.astro` 的 closeMenu/Escape 是HEAD已有逻辑，并非删除图标引入。之前自测只证明Escape能关闭菜单与字标Enter导航，**不能声称完整键盘焦点验收通过**；该问题本轮不修、不另计入20项的新阻塞或新完成项。

| 原 change／任务 | 原文 | 最终判定 | 本轮证据、尝试或阻塞 | 最小解除条件 |
| --- | --- | --- | --- | --- |
| add-official-website 0.3 | 确认应用图标的公开授权；未确认时生产构建只用文字字标，不把 `app-icon.png` 放进站点或社交分享图。 | **保留：原完成结论撤回** | 用户要求保留官网原品牌，撤回本批自行实施的文字降级和禁图标检查，恢复原图与布局；旧V1及独立验收只证明当时分支，不适用于恢复后的输入。 | 原任务保持未完成，不据恢复展示推断已核实授权，也不新增法律审查流程。 |
| add-official-website 0.4 | 确认告警通道（飞书／Discord／Slack／通用 webhook）与接收人。 | **保留：证据不足** | 本地仓库、已有功能台账和忽略证据中仍没有已配置通道与真实接收人的去敏确认。状态服务的 3 个本地测试只证明载荷、去重和投递失败行为，没有外发消息。 | 运维所有者确认线上实际启用的通道、接收人及配置存在性（不回传凭据）；未启用则明确记录关闭决策。 |
| add-official-website 7.3 | 当前 VPS 部署连续 24h 真实检查：记录内容/目录/播放/媒体段结果、延迟、字节数、失败类别；不把一次成功写成“所有用户可用”。 | **保留：验收缺证** | 本轮只读 `https://status.example.invalid/readyz` 返回 200，证明此刻存活；未拿到同一部署身份的 24h 原始检查记录，也没有启动伪造时长的轮询或媒体处理。 | 提供一个已上线部署连续 24h 的既有检查导出，含目标、时间、延迟、字节数、失败类别及缺测说明；否则完成真实 24h 观察。 |
| add-official-website 7.4 | 故障演练：阻断一个上游目标验证事件/告警/恢复；停 VPS 验证 `/readyz` 与 `/status` 不可达；SQLite 恢复演练。 | **保留：验收缺证** | 既有停服 502／恢复 200 与 SQLite 恢复记录沿用；本地状态测试通过，仅覆盖告警载荷、去重、失败与维护状态。没有在授权演练环境阻断上游并收到真实告警。 | 在获授权的演练环境执行一次上游失效→事件→真实通道收到告警→恢复，保留去敏记录并关联既有两项证据；不生产故障演练或外发消息。 |
| add-official-website 8.1 | 确认 VPS 地区/域名、证书、品牌授权、免责声明、LICENSE／THIRD_PARTY_NOTICES。 | **保留：证据不足** | 已把“未确认品牌资产时官网只用文字”写入 PRODUCT，并确认站点声明及仓库许可证入口；这不构成授权或法律核对。已有部署域／HTTPS 证据不能确定地区，第三方声明中选择性披露的迁移与许可边界仍需人工确认。 | 提供 VPS 地区来源、授权或保持降级的明确决策，并由具备责任人核对域名、证书、免责声明、LICENSE、THIRD_PARTY_NOTICES；不需要索取秘密。 |
| add-official-website 8.3 | 观察首个 24h 的误报率和延迟分布，按 p95 校准阈值；把校准值、VPS 地区和解码未验证写进功能台账。 | **保留：验收缺证** | 7.3 的同一窗口数据仍缺；没有足够观测／故障真值计算误报率与 p95，因此没有调整阈值或写入未经计算的数字。 | 用 7.3 的完整窗口和故障真值计算误报率、延迟分布与 p95，记录采用的阈值、监控点和未解码限制；无需另起第二个 24h。 |
| compose-tv-v4-from-shared-components 5.5 | 从正式TV入口以真实数据完成搜索→详情→播放→返回，保存同数据v4／NSH对照及源码／平台／来源记录；相关回归与三端check＋build通过，更新本批台账／验收证据，未通过真实流程则不宣称P4功能验收完成。 | **保留：验收缺证** | 当前完整 UI 套件包含 TV 页面 sweep，未发现失败；仅证明组合与夹具路径。TV doctor 确认缺固定 JDK 25.0.3 与 NSH Android runtime，无连接设备；未做实机正式入口真实数据、设计对照和冻结构建。 | 补齐固定工具后以正式 TV 包和合法可用真实源跑通链路，保存同数据批准设计对照及可关联源码／平台／安装包记录，三端门禁同版本。 |
| compose-tv-v4-from-shared-components 6.3 | 还原我的及历史／收藏页面；真实流程验证账号摘要、四类入口、单条／选择／本机清空、累计统计和收藏写屏障，返回恢复准确集合与目标。 | **保留：验收缺证** | 当前 UI 回归覆盖账号入口、历史选择／清空／部分失败、收藏独立和返回焦点；属于夹具/headless，不是 TV 已登录原生流程。TV doctor 两项缺工具，且无经明确授权的专用已登录 TV 账号。 | 在可用 API34 原生宿主或模拟器，用专用已登录测试账号复验真实列表、清空写屏障、累计统计及返回焦点；不能以夹具补齐。 |
| compose-tv-v4-from-shared-components 6.4 | 还原追更／预约及对应提醒入口；验证取消确认、pending／失败、删除后的焦点和身份切换隔离，不能用原型本地Set代替已提交状态。 | **保留：验收缺证** | UI 回归验证合成账号追更／预约取消、失回执、失败保留、焦点及 A/B/A 隔离，状态来自服务模型而非临时 Set；没有真实 TV 提交、失败和真实上新通知。 | 在原生 TV 专用账号执行取消／返回／切号并读回服务状态，另用获授权的真实上新事件核对提醒；失败边界独立记录。 |
| compose-tv-v4-from-shared-components 7.1 | 还原账号页并复用现有扫码／短信能力、游客合并、同步和退出；真实可用流程验证成功／取消／失败和返回，不可用能力保留诚实状态，更新账号验收记录。 | **保留：验收缺证** | UI 回归覆盖账号登录表单、手机／扫码占位、MFA、响应丢失、导入取消和退出后游客恢复的共享状态；未发送短信/真实登录，未做 TV 账号全流程。 | 授权测试账号在可用 TV 宿主完成真实可用登录／取消／失败、显式游客合并／同步、退出及返回；对不可用外部能力保留诚实失败，不虚构成功。 |
| compose-tv-v4-from-shared-components 8.2 | 完成正式入口的真实数据／真实宿主关键流程与Desktop／Web回归；TV 验收宿主为固定 API34 AVD 模拟器，遥控与系统 IME 由模拟器注入，分别记录该模拟器、macOS 真机、读屏、解码和安装包证据；物理电视、硬解与 4K 按平台限制记录，未验证项保持开放，不以headless或fixture通过替代，也不以模拟器结果宣称物理设备通过。 | **保留：验收缺证** | 本轮没有可重新关联最终源码的 API34 原生、系统 IME、读屏和包证据；doctor 因缺固定 JDK 和 NSH Android runtime 失败，adb 无设备。未把 full UI sweep 或无设备检查当作物理 TV。 | 冻结版本后补齐工具，保存实际 AVD API/ABI、APK 哈希、注入遥控/IME、macOS 真机与读屏结果；物理电视/硬解/4K 只按已有明确限制记录。 |
| desktop-window-chrome 4.4 | Leave macOS and Windows as implemented-pending-real-acceptance until observed on real machines, recording the specific unverified items: traffic-light vertical centring, caption button hit areas, Snap layout hover, and double-click behaviour. | **部分推进，仍待真实验收** | 当前分支 `cargo xtask host titlebar` 在真实 macOS 宿主、light/dark × 1180/1440 四组通过，证明预留原生控件区域且内容不裁剪。未观测 Windows，也未实际测 traffic-light 垂直居中、caption 命中、Snap hover 和双击。 | 在真实 macOS、Windows 记录上述四项及适用几何/命中；不能将现有四组 inset 回归外推为系统交互通过。 |
| desktop-window-chrome 6.2 | Verify the current Linux kept-frame implementation on a real host: exercise outside-frame resize hit testing and actual pointer resizing with app-drawn controls and the noninteractive 1 point edge; record the observed GTK shadow and rounded-corner behavior and platform limits. macOS and Windows remain on their native path. Do not restore app-owned resize handles or remove the current visible edge. | **保留：验收缺证** | 当前机器为 macOS；未在真实 Linux GTK 宿主做 frame 外沿的命中、指针缩放、阴影／圆角观察。代码和现有非交互边界未改。 | 真实 Linux 桌面会话执行外部指针缩放并记录视觉/平台限制，保留当前 kept-frame 与 1 point 非交互边界。 |
| embed-native-core 3.2 | Verify actual Desktop mixed host search/view/restart resume and UI focus/Select behavior in both approved desktop sizes and themes when host access is available; preserve pending A/B checks and do not equate headless with native host. | **部分推进，仍待真实验收** | `cargo xtask check --target desktop` 通过；完整 UI 回归通过；在 `/tmp` 的全新隔离 HOME 中运行正式 `apps/desktop/App.tsx`、包内原生核心和真实网络，成功打开并导航设置／账号／登录，无提交（V5）。不证明搜索、观看、播放、重启续播、两种尺寸与主题、Select A/B。 | 在隔离原生数据中实际搜索→详情→播放→重启续播，记录两个批准尺寸及深浅主题的焦点/Select；不触碰受保护媒体，无保护绕过或解密。 |
| migrate-account-follow 5.4 | 在真实宿主按 harness／Desktop native／Android TV 分别检查浅深、键盘／DPAD、长列表／返回／删除焦点、大字／减少动态及清单中的动效；更新当前验收所有者的受影响条目，分别记录未覆盖的读屏／跨设备流程；物理 TV 按平台限制记录，不宣称完整MVP或正式发行通过。 | **保留：验收缺证** | 完整 UI 回归覆盖追更空态、失败保留、绝对目标取消、旧请求不抢焦点、长列表返回和输入焦点，均用合成模型；没有覆盖三真实宿主或已登录 TV 的原生输入／字号矩阵。 | 在获授权专用账号和可用宿主分别录浅深、键盘/DPAD、长列表/删除焦点、大字和减少动态，未覆盖读屏/跨设备单列。 |
| migrate-account-library-sync 7.2 | 从正式入口用真实观看记录验收拉取、收藏重启、授权双写、取消、本机清空后拉取、显式导入／再导入、失败恢复及退出恢复游客；对照远端读取确认写入结果，保留原始失败。跨设备冲突／平台限制分别记录，不用合成数据计为真实通过；由文档所有者更新单一验收记录和缺口。 | **保留：具体覆盖缺证，不是既有授权不存在** | 原 7.1 与真实 manifest 记录了保留账号、收藏 `authorized-favorite-target` 取消/恢复、预约 `authorized-reservation-target` 添加/取消及 sync worker 处理既有历史/outbox 的授权；原 7.2 已记录真实拉取21历史/1收藏、取消/恢复、本机清空后拉取与退出恢复，不能否认。尚缺显式导入/再导入（原游客历史为0）、完整失败恢复、跨设备与适用原生TV覆盖。第三轮 Rust import_ 4项通过不代替云验收；复验轮账号防御性111项通过，环境与原消息核对见下节。 | 复用已核实有效的原授权及指定目标，不重复要求同一授权；先核实保留账号会话/服务可用性，实际新增导入数据或跨设备范围不能由仓库文字扩展授权。已有验收不重做来凑完成，补未覆盖路径并恢复现场。 |
| migrate-account-library-sync 7.3 | 独立审查存储／凭据／功能与实际 UI 证据，冻结本批源码后由一人运行完整 `cargo xtask verify`；依赖若有变化再跑 `cargo xtask security`。整理真实流程、边界回归、工程门禁各自结果及未验项；核对不相关改动未纳入，不擅自提交／推送／发布。 | **部分推进，独立专项已执行且P2修复复核，整项未完成** | 第三轮给出 diff 和局部验证；复验轮补防御性审查准备、文件指纹与实际完整 verify，结果详见复验报告。执行者不能把自己检查当独立全面审查；当前站点有独立功能验收并发，冻结只能声明所测具体文件集合，不能冒充全体工作区已封版。 | 领队安排独立全面审查，接手原始日志与指纹，确认候选版本和不相关变更范围；完整 verify 的真实失败与未执行阶段如实保留。 |
| migrate-account-notifications 4.3 | Run formal harness/Desktop/TV real-account acceptance for a real follow or reservation transition, mark-one/all read, restart, and owner isolation; record failures separately and do not substitute fixtures. | **保留：验收缺证** | UI 状态回归验证已读显式写、丢失响应未知、前台恢复、owner 切换清空与 late fence；状态服务本地测试非通知业务。没有真实追更／预约上新事件、真实写已读、重启及切号。 | 授权专用账号在真实服务得到一次真实状态转换，正式入口执行单条/全部已读、重启验证、owner 隔离并记录失败；不把追更添加本身当作通知事件。 |
| migrate-account-reservations 4.2 | 正式入口使用本机保留账号与真实数据观察预约列表、日历及季入口、返回和失败恢复，保留去敏证据。 | **保留：具体覆盖缺证** | 原 manifest 已记录保留账号的目标预约 `authorized-reservation-target` 日历添加、重启保留、取消与空表读回；不能否认该实际授权或已有真实结果。当前仍缺真实待上线季入口和完整失败恢复/返回矩阵，UI 合成回归只补边界。 | 沿用核实有效的原保留账号/指定预约范围；查看适用真实季入口并安全复验返回/失败。扩展到其他真实目标或新写入类型须另外明确范围，非重复索取原授权。 |
| migrate-account-reservations 4.4 | 在真实宿主检查浅／深色、尺寸／字号、焦点／按键与动效，分别记录 harness、桌面和 TV 的适用结果与限制。 | **保留：验收缺证** | 完整 UI 套件包含深/浅和数据分组、待上线预约、返回焦点，并运行至各目标；但使用合成模型，未在真实已登录 TV/原生账号上检查字号、按键和动效。 | 在专用真实账号的适用宿主按浅/深、尺寸/字号、焦点按键与实际动效逐项记录；不代替读屏或跨设备验收。 |
| wire-guest-history-management 4.2 | 以正式入口及真实内容实际播放形成的历史／实际持久化主流程为主验收，另以合成数据补边界；在 harness、macOS 和 Android TV 实际宿主完成长列表、管理选择、取消、部分失败重试、离页 pending、清空与完整焦点边界的集成验收；分开记录夹具、真实存储、原生 transport 和宿主证据，更新功能台账、feature ledger 与实施路线的本切片结果及剩余范围；验证不把 E1 等同完整 MVP、C3.2 或正式发行通过；物理 TV 按平台限制记录。 | **保留：验收缺证** | UI 套件对长列表、选择、取消、失败重试、离页 pending、清空和返回焦点有合成覆盖；Rust 收藏/历史持久化隔离 6 项通过，足以补边界但不能证明真播放产生历史及三宿主集成。未运行真实播放形成历史，以免把 fixture 入库或进入受保护媒体范围。 | 在正式入口以合法真实内容实际播放并持久化，完成 harness/隔离 macOS 与可用 TV 的长列表与失败边界；记录存储、原生 transport、宿主及受限平台，不将夹具算真实流程。 |

注：以上“本地回归通过”只说明当前分支这些受测行为未失败，不关闭需要真实数据／宿主／远端确认的任务，也不构成独立验收。

## 独立审查复验轮的授权澄清

后续[verify阶段核对与20项用户清单](./2026-12-23-verify-closeout.md)记录了前轮对合成回归一概禁止的过宽判断；2026-12-24核对为正常离线功能回归并完整执行verify，实际失败在既有TV焦点，不能声称完整通过。既有check/build、111/166项及预约真实写入未重做；本轮只补阶段/公开历史可用性证据，20项不变。私有历史401且本会话未暴露旧MCP连接，当前部署身份与24h连续性未知；先查已有导出，缺窗口才交Orca定时观察。

原始授权与环境、验收覆盖必须分开。已通过 Orca 搜索定位 ZCode 原始用户消息 `[原始授权消息ID已去敏]`，UTC `2026-12-20T20:35:31.285Z`（本地12月21日04:35），原文“账号授权的问题我授权，你大胆的验证”。相邻助手消息讨论真实账号验收；结合原保留账号计划与 manifest，核实范围为收藏 `authorized-favorite-target` 取消/恢复、预约 `authorized-reservation-target` 添加/取消及 worker 既有历史/outbox。不重复索要既有授权，不把仓库文字当新增授权；不扩展到新增游客导入数据、消息已读、其他目标、退出或其他客户端。原消息定位及去敏结果见[复验报告](./2026-12-23-review-followup.md)。

本机保留账号的 `account.sqlite3` 存在、权限600、session一条且payload非空；未读取或复制凭据。核实无其他进程占用后，以当前工作区 core-api 和原数据目录启动，实际账号已登录、同步 idle/pending0，连贯状态读取25条历史/1收藏。指定预约初始为空，添加和恢复取消均获真实 ACK/confirmed，最后完整成员集合恢复原状；没有新增历史、导入、注销或消息写入。这是当前 API/服务的真实辅助证据，不是正式入口或TV验收，不能关闭7.2或预约4.2的完整任务。导入/再导入、完整失败恢复、真实事件与适用TV覆盖仍开放；剩余20项不等于绝对无法完成，逐项结果见复验报告，725 UI、4标题栏、原生smoke不外推。

## 本轮验证

证据目录为工作区忽略目录 `artifacts/openspec-completion-2026-12-23/`，不是已提交交付。

| 编号／命令 | 范围与结果 |
| --- | --- |
| V1 `pnpm check`、`pnpm test`、`pnpm build`、`BASE_PATH=/hongguo-tv/ pnpm build`（在 `apps/site`） | Astro 类型 12 个文件 0 errors/warnings/hints；既有 4 项测试通过；生产及项目子路径构建各产出 3 个 HTML 页并通过产物测试。构建产物确无待授权图标或旧引用；人为把现有客户端 PNG 复制成 Astro 风格的带哈希文件 `_astro/app-icon.hash.png` 时负向检查退出 1，随后移除了注入文件，没有改客户端资产。 |
| V1 本地真实浏览器 | `BASE_PATH=/hongguo-tv/ pnpm preview --host 127.0.0.1 --port 4321`（127.0.0.1 上的生产构建）。1440×900 主题切换至 dark 后无横向溢出、文字名称为“红果”、图片 0、favicon `data:,`、控制台无错误；390×844 点击主题与下载菜单进入 `/hongguo-tv/download/`，light、当前项“下载”、菜单收起、无横向溢出；重新打开菜单后 Escape 关闭，键盘聚焦首页字标并 Enter 返回 `/hongguo-tv/`。截图和 DOM 结果保存在证据目录。此为本机同一构建，非其他浏览器/读屏或线上验收。 |
| V2 `cargo xtask check --target desktop` | Rust/NSH 静态检查退出 0（日志 `desktop-check.log`）。 |
| V3 `cargo xtask ui test --target all` | 完整现有多目标 UI 套件退出 0：14 个报告段合计 **755 tests：725 passed、0 failed、30 skipped**。包括账号/同步/追更/预约/通知/历史管理、返回焦点和 TV 页面 sweep。初筛用错过滤匹配 0 项，未算覆盖；不将完整套件的合成测试称为真实账号或宿主验收。 |
| V4 `cargo xtask host titlebar` | 真实 macOS 前景宿主 light/dark × 1180/1440 四组均通过（`titlebar.log`），为本轮 4.4 的部分证据，不覆盖 Windows 或列出的系统交互。 |
| V5 隔离 HOME 的 `cargo xtask host smoke` | 使用 `/tmp` 下全新 HOME 和复制的既有 NSH 依赖缓存执行正式 `apps/desktop/App.tsx`；原生核心与真实网络，设置→账号→登录框打开，无提交，1 项通过（`native-smoke-final.log`、`settings.png`、`account-login.png`）。证明当前成品入口可启动与导航；不完成 3.2 的搜索/播放/续播、双尺寸主题或 Select。 |
| V6 局部 Rust 回归 | `cargo test --locked -p hongguo-provider-hongguo --lib import_`：4 passed；`cargo test --locked -p hongguo-status --bin hongguo-status alerts`：3 passed；`cargo test --locked -p hongguo-library --test library_favorites`：6 passed，均 0 failed（对应 `rust-*.log`）。本地断言/重复、去重及持久化边界，不提供真实云写入或上游告警投递证据。 |
| V7 静态阻断项 | `cargo xtask doctor --target tv --json` 退出非零：缺固定 JDK 25.0.3（找到 25.0.2）和 NSH Android runtime 组件；`adb devices -l` 没有设备。现有两个 API34 AVD 目录存在不等于已运行或已验收。没有安装全局工具、改配置或启动/清空保留 AVD。 |
| V8 状态服务只读探测 | `curl --max-time 15 .../readyz` 返回 200，仅说明本刻可达。未使用凭据访问维护者数据、未执行媒体处理或生产故障演练、未发送通知。 |

## OpenSpec、差异与范围核验

最终命令结果保存在 `validations.txt` 与 `final-*.json`：

| 命令 | 实际结果与归因 |
| --- | --- |
| `openspec list --json` | active `changes: []`，未产生新 active change，9 个归档保留。 |
| `openspec validate --changes --strict --json` | 0/0，退出 0。 |
| `openspec validate --specs --strict --json` | 55/56，退出 1；唯一失败是未改动的既有 `continue-watching` requirement 正文超过 500 字符，本轮未改任何主规范、不借机修改无关规范。 |
| `openspec validate --archived --strict --json` | 36/47，退出 1；11 个归档共 25 项未勾选（主范围 20＋历史 5）。官网 50/55；任务计数减少来自 0.3 降级分支完成，不是伪造真实验收。所有失败均为未完成，非新增格式错误。 |
| `git diff --check` | 退出 0；无尾随空白或冲突标记。 |
| `python3 artifacts/openspec-completion-2026-12-23/audit.py` | 当前主范围 **174/194**、历史 **113/118**。相对 HEAD 所有主范围勾选差异仅：官网 0.3 `[ ]→[x]`、官网 8.2 前轮 `[ ]→[x]`、桌面 5.4 前轮取消移除；其他标记未改。相对本轮开始快照 128 条仅 5 个已跟踪路径经本轮有意更新（台账、官网归档说明/任务、closeout、review），其余保留；本轮另有干净起点上的站点实现、测试、README 和新报告。所有归档 Markdown 相对链接可解析，无缺失。 |

## 改动物清单与最终版本

源码与站点本轮修改：

- `apps/site/src/layouts/SiteLayout.astro`：favicon 改为空数据地址，移除页头／页脚 `<img>`，保留文字字标和可访问名称。
- `apps/site/src/styles/global.css`：删除无消费者的 `.brand-icon`、`.footer-icon`。
- `apps/site/public/brand/app-icon.png`：删除待授权公开副本；`packages/ui/assets/brand/app-icon.png` 未动。
- `apps/site/package.json`：生产构建后自动执行产物隐私/品牌回归。
- `apps/site/test/build/branding.test.mjs`、`apps/site/README.md`：新增针对真实构建产物的回归与启动/授权边界说明。

直接关联文档：

- `docs/PRODUCT.md`、`docs/feature-ledger.md`：记录公开图标授权尚未确认、官网采用文字降级及本地验证事实，明确未发布。
- `openspec/changes/archive/2026-12-23-add-official-website/tasks.md`、同目录 `archive.md`：只补记 0.3 的降级分支，更新 50/55 与 2.5/8.1 的准确边界。
- `openspec/changes/archive/2026-12-23-task-review.md`、`2026-12-23-mvp-closeout.md`：保留第二轮历史基线，加第三轮最新 174/194、20 项结论，避免继续声称原计数或未改业务代码。
- 本报告 `openspec/changes/archive/2026-12-23-task-completion.md`：21 项逐项状态、交接与证据索引。

最终版本与交付边界：

- 原始基线及最终 HEAD：主仓库 `$MAIN_CHECKOUT` `master` 干净，HEAD `d28832ad1267918c8aefe09e02f153e0ac8fae6d`；工作区 `bijinfeng/chore-archive-openspec-changes`，同一 HEAD。主仓库未包含任何一轮归档、清理或此站点的未提交改动。
- 代码、文档与归档改动仅在 dartfish 工作区（构建/依赖和证据位于其忽略目录）；验收还生成了工作区 `.local/native-smoke-home` 和 `/tmp/hongguo-smoke-home.tEuf2O` 的隔离运行数据，不是交付源码。没有提交、暂存、推送、PR、合并、发布、部署、全局工具安装或系统配置改动。前两轮 128 个脏路径的目标全部保留，其中上述 5 份为第三轮有意更新；未发现并发覆盖或意外业务代码变化。
- 残留风险：未发布的线上站仍保留旧版本；真实 TV/macOS/Windows/Linux 的完整宿主矩阵、账号导入/再导入及失败恢复、真实事件、告警实际投递和24h观察未补齐。账号原授权已核实，指定预约真实添加/取消辅助证据已补入，不能再概括为无真实云写；仍不得由API/本地页面/夹具/单刻健康推断整项完成。

## 独立审查与功能验收交接

在 dartfish 工作区读取最终改动（不修改/暂存）：

```sh
git diff -- apps/site/package.json apps/site/public/brand/app-icon.png \
  apps/site/src/layouts/SiteLayout.astro apps/site/src/styles/global.css \
  docs/PRODUCT.md docs/feature-ledger.md
git diff --no-index /dev/null apps/site/test/build/branding.test.mjs
git diff --no-index /dev/null apps/site/README.md
git status --porcelain=v1 -uall
```

独立功能/交互复查从已装本地依赖重启站点（先构建子路径，再用它已有的 127.0.0.1 preview，避免与用户线上页面混淆）：

```sh
cd apps/site
pnpm install --frozen-lockfile --ignore-scripts
pnpm check && pnpm test
BASE_PATH=/hongguo-tv/ pnpm build
BASE_PATH=/hongguo-tv/ pnpm preview --host 127.0.0.1 --port 4321
```

打开 `http://127.0.0.1:4321/hongguo-tv/`，以独立检查者复核 1440／390 两尺寸浅深主题下的字标位置、菜单开合与下载导航；菜单Escape焦点返回已有上述P2问题，不再笼统声称完整键盘通过。独立0.3验收已完成，旧自测仍不替代其他独立验收。产品真实路径按各任务和已核实原授权的指定目标继续；不把范围内已授权收藏/预约一概称为未授权，也不将仓库文字扩展为新导入、消息、部署或生产写入的许可。24h观察的调度与证据另交领队。

登录review-fix：独立审查已实际执行并确认P2，已最小修复消费方保存身份补取后的已校验client凭据，在原owner/attempt围栏内使用，三条新合成集成回归与两项既有围栏/切换回归通过（明确过滤，仅5项、非全量/完整verify）。7.3仍不补勾；sync失败路径刷新风险另列，见[登录修复证据](./2026-12-23-login-refresh-fix.md)。
