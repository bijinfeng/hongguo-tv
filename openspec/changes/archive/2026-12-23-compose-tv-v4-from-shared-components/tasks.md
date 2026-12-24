# Tasks

状态：生产组件与页面已接线，完整验收未结束。2026-12-10 产品决定移除榜单雷达；以下涉及 radar 的已完成项仅记录当时范围，不再作为当前验收要求。仅在任务的实现与全部退出条件均满足时勾选；未勾选项包含已写代码但真实流程或专项边界仍缺证的情况。当前证据和阻塞统一见 [功能台账](../../../../docs/feature-ledger.md#tv-v4-组件化重设计)。依赖顺序、组件边界与回退策略见[技术方案](./design.md)，视觉基线见[TV设计说明](../../../../docs/design/tv-redesign.md)。每批通过自身出口后再推进下一批，不自动提交或推送。

## 1. P0 — 源码基线与原生度量

- [x] 1.1 记录实施时的工作区改动、相关活跃变更及TV页面／组件映射；核对本方案的拥有者与当前源码，交付包含诊断、演员、提醒、雷达及系列／季的完整功能保留表。
- [x] 1.2 用现有TV预览记录720p／1080p及可用4K场景的windowSize、pixelRatio、fontScale、系统insets和onLayout结果；确认逻辑单位与文字仅缩放一次，保留实际宿主证据及不可测限制。
- [x] 1.3 将v4基础值、列数档位、局部宽度规则与安全区映射到现有主题键／组件API；核对搜索与榜单差量无未处理冲突，交付映射表与已确认的宿主度量结论后进入P1。

## 2. P1 — 主题与交互基础组件

- [x] 2.1 扩展design-tokens生成器，支持可选colors-tv与rounded-tv覆盖并验证未知键／非法值；生成器回归证明缺省兼容且Desktop／Web输出不变，更新DESIGN对应token契约。
- [x] 2.2 将v4 TV字级、controls、spacing、圆角、颜色和导航语义值写入DESIGN并生成主题；通过design:codegen --check、相关生成器测试及三端check＋build，禁止直接修改生成结果。
- [x] 2.3 补齐UiText、Button、IconButton及NavigationItem的有限呈现契约；用同源样板验证current／selected／focus／pending／disabled、主导航确认才切换及桌面默认行为，更新UI包API说明。
- [x] 2.4 补齐受控RemoteKeyboard及TV输入组合；验证字母／数字、退格、清空、中文IME、长查询和取消编辑，确认组件不持有搜索请求或第二份最近搜索。
- [x] 2.5 实现tv-layout派生规则与SafeFrame，统一TV根insets所有权；对临界字号档位与窄区域减列做定向回归，在原生宿主验证安全区只应用一次且焦点轮廓不裁切。
- [x] 2.6 核对Dialog、ConfirmDialog、SidePanel、Popover的TV安全尺寸与初始／返回焦点；组件预览覆盖浅深、100%／130%／200%文字、原生返回与减少动效，通过P1样板检查并记录实际证据。
- [x] 2.7 按钮、卡片和输入框各只有一个焦点轮廓拥有者；普通静态元素不加入动作焦点，保留显式阅读区域、只读选择与读屏语义；回归禁用／恢复、原生弹层窗口和IME切换，保存实际宿主证据。

## 3. P2 — 内容、选集与影院基础组件

- [x] 3.1 为Cover／PosterCard／ContinueCard／ResultCard／RankingCard补有限完整画幅与紧凑呈现；同源预览验证横竖图、长标题、图片失败及桌面原默认取景，更新内容API说明。
- [x] 3.2 调整DateChoice、SeasonChoice、EpisodeRange／Rail及CinemaEpisodeButton的大字布局；验证10／8／6列与局部减列、1000集范围滚动及播放／浏览／锁定／禁用的独立状态。
- [x] 3.3 补齐CinemaStage／Controls、Progress／Slider与播放面板所需呈现；在同一真实media surface上验证竖片比例、控制层可达、进度预览取消和焦点交接，保留桌面影院行为。
- [x] 3.4 完成SettingsRow／Section／Switch及Notice／Empty／Spinner／Skeleton／Toast的TV布局；同源预览验证200%文字与全部诚实反馈状态，执行相关UI测试、三端check＋build并更新组件覆盖表，作为P2出口。

## 4. P3 — 业务组件组合

- [x] 4.1 扩展唯一PosterCollection支持grid／shelf，按可用宽度与列数计算卡宽；回归验证虚拟化、kind:id、分页、ID＋offset返回、重排、焦点项删除和旧focusGuard，替换TV桌面四列公式。
- [x] 4.2 将SearchForm、RemoteKeyboard、最近搜索、真实发现／联想和结果列表组合为搜索工作区；通过取消／晚到响应／输入及结果独立滚动／返回回归，确认查询与请求仍归原controller。
- [x] 4.3 组合详情正文、季与选集浏览、播放操作层；验证浏览不写观看记录、仅精确可播身份进入原playback、选集返回及媒体会话不重建。
- [x] 4.4 组合我的账号摘要与四类片库内容，复用History／Following／Reservations既有拥有者；回归游客／账号切换、pending、失败、管理删除后焦点，确保收藏／追更／预约及历史互不串状态。
- [x] 4.5 为本批真实复用的组合补边界fixture和窄API说明，复用现有页面子目录并只提升多处共享组合；通过相关app测试与三端check＋build，明确fixture仅为边界回归后进入页面批次。

## 5. P4 — 发现到播放的完整页面切片

- [x] 5.1 装配TV四入口外壳和次级页头，接入typed子route与现有NavStack来源；验证隐藏页无重复业务挂载、无焦点／读屏泄漏、请求归属正确、主导航确认才提交，桌面Browse保持原行为。
- [x] 5.2 还原精选与找剧，组合真实Hero、续播、目录与筛选；对照v4核查字级、密度、完整图片和无重复筛选，验证真实类型／题材／排序与各读取状态。
- [x] 5.3 还原搜索页面，接入搜索业务组合；在TV遥控和中文IME下验证提交、最近搜索、真实结果、空／失败、分页和精确来源恢复，不展示未经验证的拼音能力。
- [x] 5.4 还原详情与播放页面；验证季／演员／相关内容入口、真实可播权限、控制层与分层Back、下一集／季和返回，确认既有媒体／checkpoint协议没有被视觉层替换。
  - 2026-12-20：详情／演员／相关／季切换由 `cargo xtask tv rankings run --suite detail-extras --profile all`（light/dark/large-text 53/53/54 项，`artifacts/rankings-ui/android-real-adapter/2026-12-20T10-08-58-695Z`）及 Web live-discovery 真实演员流程覆盖；当前工作区 native debug TV APK 在 API34 arm64 AVD 经真实 Xifan／Hema 上游通过 `providers` 25 项与重启 `providers-resume` 16 项（真实详情、首集解码播放、暂停／seek、分层 Back、分源历史、重启续播，`artifacts/playback/native-business-tv/providers-*.log`、`providers-manifest.json`）；播放器控制层／下一集／锁定后继／返回由 `cargo xtask tv browsing player --profile all` 四档各 32 项、`host media web` 1/1 与 `live-playback` 真实 Hema 检查点覆盖；真实红果 `play/info` 失败保持诚实。
- [ ] 5.5 从正式TV入口以真实数据完成搜索→详情→播放→返回，保存同数据v4／NSH对照及源码／平台／来源记录；相关回归与三端check＋build通过，更新本批台账／验收证据，未通过真实流程则不宣称P4功能验收完成。
  - 2026-12-20 进展：当前工作区 native debug TV APK 在 API34 arm64 AVD 经真实 Xifan／Hema 上游完成聚合搜索→来源页签→详情→首集播放→暂停／seek→分层 Back→返回搜索→分源历史，并强杀重启续播（`providers` 25 项、`providers-resume` 16 项；`artifacts/playback/native-business-tv/`）；真实红果搜索／详情可用但播放失败。仍缺同数据 v4／NSH 对照材料与三端 build 冻结证据，5.5 保持未勾选。

## 6. P5 — 榜单、日历与我的片库页面

- [x] 6.1 还原榜单侧栏与网格，复用真实选择树及分页；验证32面板／八层、同ID跨维度、演员／剧集同ID、缺rank不补序号和减列后返回，保留雷达独立入口。
- [x] 6.2 还原日历／新剧，接入既有日期、页游标与预约动作；真实流程验证切日、失败重试、详情返回和预约结果，未来／锁定项目不伪造可播。
- [ ] 6.3 还原我的及历史／收藏页面；真实流程验证账号摘要、四类入口、单条／选择／本机清空、累计统计和收藏写屏障，返回恢复准确集合与目标。
- [ ] 6.4 还原追更／预约及对应提醒入口；验证取消确认、pending／失败、删除后的焦点和身份切换隔离，不能用原型本地Set代替已提交状态。
- [x] 6.5 检查演员、Notifications、Radar及系列／季在新导航中全部可达；完成本批浅深／大字对照、相关回归与三端check＋build，更新对应台账／验收项，保留真实流程缺证限制。

## 7. P6 — 账号、设置与维护页面

- [ ] 7.1 还原账号页并复用现有扫码／短信能力、游客合并、同步和退出；真实可用流程验证成功／取消／失败和返回，不可用能力保留诚实状态，更新账号验收记录。
- [x] 7.2 还原设置及更新、本机数据维护，整合届时诊断并行变更；回归偏好读写、危险操作确认、真实能力门控与诊断默认关闭，确保没有新增未授权生产字号偏好。
- [x] 7.3 还原关于信息页；核对版本／许可，验证返回可达。支持与打赏、应用推荐 2026-11-27 由用户排除：移除入口、信息页与未配置占位，不作为本变更遗留缺口。
- [x] 7.4 更新设置／信息页对应组件用法与台账／验收项，完成长内容、大字、浅深、遥控与失败状态对照；相关回归、三端check＋build通过后进入整体收敛。

## 8. P7 — 整体验收与收敛

- [x] 8.1 完成全部产品页面及同源组件预览的v4还原矩阵；覆盖标准／保守安全区、浅深、100%／130%／200%、720p／1080p及可用4K，记录长名、坏图、1000集、IME、焦点返回／删除和减少动效结果。
- [ ] 8.2 完成正式入口的真实数据／真实宿主关键流程与Desktop／Web回归；TV 验收宿主为固定 API34 AVD 模拟器，遥控与系统 IME 由模拟器注入，分别记录该模拟器、macOS 真机、读屏、解码和安装包证据；物理电视、硬解与 4K 按平台限制记录，未验证项保持开放，不以headless或fixture通过替代，也不以模拟器结果宣称物理设备通过。
- [x] 8.3 清理已被稳定接线取代的旧TV布局与重复产品路由，保留同源开发预览；执行pnpm verify、design:codegen --check、ui:icons:check及本批必要check＋build，完整记录失败与既有skip而不放宽门禁。
- [x] 8.4 对照全部差量场景汇总证据，将实际实现／未验状态分别更新到唯一负责文档；检查规格、组件API和页面映射一致且无重复状态拥有者，再交付整体评审，未满足项不提前勾选。
