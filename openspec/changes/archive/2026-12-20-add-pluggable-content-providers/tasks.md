# Tasks

## 1. 基线、并行变更与契约固定

- [x] 1.1 核对 `migrate-rust-playback`、`migrate-account-library-sync` 和当前 v4 library/搜索/播放实现，记录可复用接口、未完成项与冲突点；产出基线记录并通过 `openspec status` 与现有定向测试重跑。
- [x] 1.2 固化红果单平台行为矩阵（搜索、详情、季、建议、浏览、播放、历史、桌面/TV 焦点）和迁移前数据库样本；测试覆盖现有成功、空、错误和取消路径。
- [x] 1.3 建立 Provider 夹具目录，加入一个非数字 ID、不同分页和不同媒体类型的第二 Provider 合成样本；离线测试证明夹具不访问公网且不复制 GPL 项目代码/文案。
- [x] 1.4 在 `docs/ARCHITECTURE.md` 或独立 `docs/providers.md` 记录 Provider/Route/Resolver 术语、兼容字段和 GPL/MIT 边界；文档中的命令/路径在仓库内可核对。
- [x] 1.5 固化协议与实现边界：`hongguo-core` 只保留 wire DTO、枚举、schema 和协议常量；通用 SPI、校验与错误语义进入 `hongguo-provider-runtime`，平台实现各自独立；boundary test 拒绝实现依赖、trait、业务函数、默认来源和平台标记。

## 2. 身份模型与 Provider registry

- [x] 2.1 在 `hongguo-core` 只新增 Provider 稳定 ID、内容 kind、`ContentRef`、能力片段和 Route 的 wire 类型；通用校验与扩展行为放在 `hongguo-provider-runtime`；单测覆盖非数字 ID、同 ID 不同 Provider、非法/超长 ID。
- [x] 2.2 为 `Drama`、`Episode`、演员和相关 wire DTO 增加 `provider_id`，wire 缺省只表示未限定，新响应始终序列化；host 请求归一化与 library 读取兼容把空值解析为历史 `hongguo`，旧 fixture 和 v4 entry_json 兼容测试通过。
- [x] 2.3 在 `hongguo-provider-host` 实现不可变 registry 快照、重复 Provider/route 拒绝、协议版本校验、启停替换和历史来源归一化；单测覆盖重复注册、未知版本、禁用后保留历史。
- [x] 2.4 让 web/native/core-api 共享同一 registry，移除“各自构造唯一 CatalogClient”的隐式假设；HTTP/native parity 与初始化失败不 ready 的测试通过。
- [x] 2.5 增加 Provider 列表/状态契约（显示名、能力、启用、版本、publisher、信任状态），旧 Capabilities 布尔值由实际能力推导；契约测试覆盖无可用播放线路和禁用 Provider。
- [x] 2.6 运行 codegen，更新 `packages/contracts`/`packages/core-client` 类型；`codegen --check` 与旧客户端兼容测试通过。

## 3. 红果 Provider 包装

- [x] 3.1 把现有 `CatalogClient` 的 search/detail/suggestions/category/rankings/calendar/feed/actor/seasons 包装成 `hongguo` 的 web 线路，不重写解析器；现有 fixture 回归全部通过。
- [x] 3.2 把 App 目录补全和现有目录合并行为登记为 `hongguo.app` 线路；测试证明 web→App 只改变线路、不改变 Provider/series 身份。
- [x] 3.3 为 hongguo 保留 `source=web`、`next_offset` 和十进制 ID 适配，并在 route 边界拒绝其他 Provider 的格式；兼容与非法输入测试通过。
- [x] 3.4 验证所有 hongguo 线路仍禁止 caller 注入 endpoint、redirect、cookie 和账号凭据；loopback/网络边界测试通过。
- [x] 3.5 只有一个 Provider 时，详情、搜索、历史和状态输出仍通过现有红果回归；记录未变的视觉/焦点基线。

## 4. 搜索、cursor 与聚合目录

- [x] 4.1 增加单 Provider 搜索参数和 `GET /api/v1/search/aggregate` DTO/路由，支持 all 与显式 Provider 列表；HTTP/native 输入校验和 legacy 路由基线测试通过。
- [x] 4.2 实现有界内存 cursor 存储（随机 ID、TTL、容量、query/filter/Provider 绑定）；单测覆盖跨 Provider、改 query、过期、重启、容量淘汰。
- [x] 4.3 实现聚合搜索并发、每 Provider 预算/总 deadline、组内顺序和组内去重；测试覆盖一组成败、全部失败、慢 Provider、相同 native ID 跨组成立。
- [x] 4.4 实现组级续页与部分失败恢复，重试只请求失败组并复用其未消费 cursor；集成测试证明成功组不被重刷。
- [x] 4.5 让 detail/episodes/suggestions/actors/seasons/category/rankings/calendar/feed 端点接受可选 `provider_id`，省略时由 host 兼容层解析为历史 `hongguo`；能力缺失返回 `unsupported`，不返回空成功。
- [x] 4.6 让搜索建议按选中 Provider 读取，并在 all 模式不冒充全平台建议；HTTP/native parity、空词、取消和 malformed envelope 测试通过。
- [x] 4.7 增加 Provider/聚合/分页 OpenAPI 和 TS 示例，验证生成类型可被 core-client/app 消费；文档示例与实际路由一致。

## 5. Library v5 与 Provider-qualified 历史

- [x] 5.1 设计并实现 v5 schema：history/favorites/同步相关表增加 `provider_id` 和复合键，旧行填 hongguo；在 v4 副本上升级测试通过。
- [x] 5.2 实现 v5 事务、备份、完整性/owner 检查和失败保留；模拟中断/损坏后原库仍可打开，备份存在且不含部分迁移。
- [x] 5.3 更新 Progress/Remove/Clear/Favorite 模型与校验，wire 缺省不写入平台常量，由 library 兼容层解析为历史 `hongguo`，返回记录总带 Provider；同 native ID 跨 Provider 的增删测试通过。
- [x] 5.4 保证历史/收藏读取、移除、清空、并发写和重启恢复只作用于 Provider 限定条目；现有游客历史行为回归通过。
- [x] 5.5 明确非 hongguo 记录不进入旧账号同步队列，避免声称云同步；同步队列迁移和 UI 状态测试覆盖该边界。
- [x] 5.6 记录 v5 向前迁移/旧版本拒绝打开/回退策略，验证未知 Provider 行保留且不删除用户数据。

## 6. 播放线路、媒体候选与历史衔接

- [x] 6.1 给 `PlaybackRequest` 加 Provider 和复合身份，验证后只调用该 Provider 的 resolver route；跨 Provider 同名/同 ID 不被选择，单测通过。
- [x] 6.2 把现有 `PlaybackSource` 家族映射为 hongguo resolver routes，保留现有预算和 `stops_recovery` 行为；播放回归矩阵通过。
- [x] 6.3 实现同 Provider 的 recoverable/stop 错误分类与线路回退；超时、空响应、访问拒绝、地区/DRM、身份不匹配测试通过。
- [x] 6.4 定义 MP4/HLS 媒体候选和 host-only source；host 未实现 HLS 时返回明确 unsupported，MP4 仍走现有 Range/完整文件路径。
- [x] 6.5 为插件候选复用 HTTPS/域名/私网/DNS rebinding/redirect/大小/超时校验；loopback、私网、跨域 redirect 和危险 header 测试通过。
- [x] 6.6 证明换 Provider、换集、取消、最后 owner 离开和失败都不写新历史；迟到结果不能替换当前媒体。
- [x] 6.7 更新播放状态/错误契约和生成类型，HTTP/native/core-client 的 Provider 参数与历史衔接测试通过。

## 7. 共享 Provider UI 与搜索交互

- [x] 7.1 在 app store 增加 provider resource、搜索 scope 和每 Provider generation/abort 状态；页面级测试覆盖切换来源、旧响应迟到、query 变化。
- [x] 7.2 在 `packages/ui` 的 `ProviderNotice` 与 `PosterCard` 提供共享来源展示，桌面来源页签复用官方 `Tabs`、TV 使用官方 `Button` 下划线页签以保证 D-pad 可达，并复用现有主题、焦点与 motion token；组件/页面测试覆盖文字来源、键盘/遥控焦点、浅深色。
- [x] 7.3 搜索页增加“全部/具体来源”来源页签，只有一个搜索来源时不显示；桌面放在标题下方、TV 放在右侧结果区顶部，不新增搜索页或一级导航；两端焦点/返回测试通过。
- [x] 7.4 聚合结果使用来源页签＋单网格：全部按来源交错并带来源标，单来源隐藏来源标；一个加载更多按当前范围推进，测试覆盖同名跨组、组内重复、单来源续页不影响其他来源。
- [x] 7.5 搜索部分失败在网格上方按来源内联重试，当前范围全部失败显示聚合失败，不把失败来源显示为空；提示中包含来源名和可执行恢复动作。
- [x] 7.6 混合来源网格的搜索卡显示来源标，单一来源页签不重复显示；accessible name 在重名时包含来源；视觉/语义测试通过。
- [x] 7.7 all 模式不显示单一平台 typed suggestions，选中 Provider 后按能力显示；最近搜索、清除和提交行为回归通过。
- [x] 7.8 从详情返回搜索恢复原组、锚点、选中项和焦点；新 query/来源变化后不恢复失效旧结果，桌面/TV 测试通过。

## 8. 发现页来源作用域、历史与播放连续性

- [x] 8.1 为分类/榜单/日历/推荐/Home 等 Provider-specific 页面增加 page scope 和每 Provider 快照；切换来源取消 pending，并恢复该来源上次已提交选择/位置。
- [x] 8.2 实现多 Provider 时的紧凑来源选择；单 Provider 仅显示来源标识；源不支持页面时显示命名 unsupported 状态和可用来源切换。
- [x] 8.3 验证页面切换不把 A 的 filter/session/offset 发给 B，切回 A 恢复其已加载状态；页面级集成测试通过。
- [x] 8.4 历史及已有本地收藏条目增加 Provider badge、“全部来源”过滤和来源不可用状态；不可用条目不自动打开同名剧，启用/重试动作可执行。
- [x] 8.5 详情页显示 Provider，季/演员/推荐限制在同一 Provider；Provider 缺少能力时隐藏或标注，不显示空内容。
- [x] 8.6 播放器错误保留 Provider/详情来源，提供重试和同 Provider 线路切换；失败和无来源时不出现跨平台换源按钮。
- [x] 8.7 续播使用 provider+series+video，返回历史/搜索/详情恢复正确组与焦点；桌面/TV 焦点矩阵和重启续播测试通过。
- [x] 8.8 运行单 Provider 视觉回归，确认来源选择不出现、现有布局/字号/动效未被破坏；记录桌面与 TV 截图/证据。

## 9. 第二个真实 Provider（先内置）

- [x] 9.1 评估并选定第二个真实 Provider，记录合法访问方式、ID/分页差异、搜索/详情/选集/播放能力、媒体类型和是否 HLS；产出决策记录与脱敏夹具。
- [x] 9.2 实现第二 Provider descriptor、能力和搜索/详情/选集 route，接入 registry；离线测试覆盖非数字 ID、不同分页和身份校验。
- [x] 9.3 实现其可选 browse/suggestions 等能力，能力缺失保持 `unsupported`；capability/status/UI 降级测试通过。
- [x] 9.4 若该 Provider 提供 MP4，接通同 Provider 播放回退；若仅 HLS，则实现 host HLS 投递并覆盖 playlist/segment/header/大小/取消测试，否则把 HLS 保持明确 unsupported。
- [x] 9.5 使用真实入口和数据完成搜索→详情→选集→播放→历史→重启续播；记录来源、宿主、数据和未验证限制，fixture 不作为真实成功。
- [x] 9.6 在桌面/TV 完成多来源搜索、来源切换、历史恢复和不自动跨平台合并的可见验收；更新功能台账与未完成项。

## 10. 插件 manifest、网络边界与声明式 HTTP

- [x] 10.1 定义版本化 plugin manifest、Provider 身份、能力、route、publisher/签名、域名、权限和兼容范围；schema/negative fixtures 测试通过。
- [x] 10.2 实现 manifest/package 签名校验（含 key fingerprint、更新 key 变更）和 debug 仅未签名开关；篡改、过期、未知协议测试通过。
- [x] 10.3 实现插件安装/启用/停用/更新/移除和私有配置存储，默认停用、权限变更重新确认、失败回滚；生命周期单测通过。
- [x] 10.4 实现声明式 HTTP 模板/MacCMS JSON/XML 映射，拒绝任意 host、方法、文件/环境访问和不受控 header；fixture 请求字节与错误测试通过。
- [x] 10.5 抽出所有插件/远程请求共用的 network guard：HTTPS、allowlist、私网/DNS rebinding、redirect、deadline、响应大小、并发；安全单测覆盖每类攻击。
- [x] 10.6 实现插件错误/身份/cursor/响应上限的规范化，malformed 数据不成为完整成功；conformance 测试覆盖搜索、详情、选集、播放候选。
- [x] 10.7 确保插件候选媒体仍走 host 媒体校验和 opaque 句柄，不向客户端暴露 URL/header/cookie；集成测试通过。
- [x] 10.8 写入插件作者文档和本地开发/签名示例，验证示例 manifest 能被 host 拒绝/接受于预期分支；文档命令可运行。

## 11. 远程 Provider 服务与插件设置界面

- [x] 11.1 定义远程服务 HTTPS 协议操作和请求/响应 schema，只发送必要 query/cursor/ID/配置，不发送宿主凭据/历史；契约测试通过。
- [x] 11.2 实现远程 client 的 provider 身份校验、超时/大小/redirect/错误映射和组级部分失败；服务不可达/identity mismatch 测试通过。
- [x] 11.3 在现有设置模型中增加“内容源”面板，桌面沿用 tabs、TV 沿用左侧 rail：列表、详情、能力、版本、publisher、签名、域名、权限、最近错误；桌面/TV 页面测试通过。
- [x] 11.4 实现添加/启用/停用/更新/移除交互与确认框，启用前展示网络/能力权限，更新新增权限需重新确认；流程测试通过。
- [x] 11.5 停用/移除取消 pending、立即从搜索/浏览排除，历史保留并显示来源不可用；集成测试通过。
- [x] 11.6 覆盖插件设置错误、无效签名、不可达、远程权限变化、TV 遥控和 200% 字号；记录截图/视觉复审，不以 headless 自证全部 UI。

## 12. 集成与交付验证

- [x] 12.1 运行完整 Rust/HTTP/native/TS 定向测试、`cargo xtask verify`（替代已退役的 `pnpm verify`）、codegen、OpenSpec strict 和依赖 security；分别记录既有阻塞与新增问题，不通过放宽门禁变绿。
- [ ] 12.2 在真实红果入口完成单 Provider 回归：搜索→详情→选集→播放→返回→重启续播；记录实际数据、宿主和未验证限制。
- [x] 12.3 在第二个真实 Provider 完成多来源回归：分组搜索、独立续页、部分失败、来源切换、历史恢复、无跨平台自动合并；记录失败与限制。
- [x] 12.4 在桌面与 TV 模拟器完成浅深色、字号、reduced motion、remote focus 和来源不可用矩阵；截图/交互证据独立复审。
- [x] 12.5 在 v4 数据库副本上完成真实升级/重启/移除/清空/未知 Provider 保留验证；确认备份与旧版本拒绝打开行为。
- [x] 12.6 核对许可证、依赖、生成目录、日志和 fixture 无 GPL 代码、真实凭据、上游 URL 或个人信息；更新功能台账并列出未完成项。

## Workflow follow-up

- 规格、设计和任务经 review 后再进入 apply；当前 checklist 存在不代表任何实现或验收已完成。
- 归档或同步主规格只在实现与验收满足项目要求后按用户指令执行。
- 第二阶段真实 Provider 的选择若改变 HLS 交付范围，先更新 decision 记录和相关任务，再继续实现。
