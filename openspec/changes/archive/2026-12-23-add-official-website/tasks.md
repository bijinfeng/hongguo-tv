# Tasks

## 0. 先确认再开工

- [x] 0.1 确认 VPS：阿里云（地址已去敏）、Ubuntu 24.04、systemd；运维域名已去敏。状态页同源读取 API，不再需要 Pages CORS allowlist。
- [x] 0.2 确认 GitHub Pages 使用项目站 `https://bijinfeng.github.io/hongguo-tv/`，构建默认 `site`／`base` 按仓库推导。
- [ ] 0.3 确认应用图标的公开授权；未确认时生产构建只用文字字标，不把 `app-icon.png` 放进站点或社交分享图。
  - 2026-12-24 用户纠正：保留官网原有品牌展示，撤回本批自行扩大的纯文字降级及禁图标检查，恢复原页头、页脚和 favicon。此前仅凭降级分支勾选本项的结论撤回；恢复原图不代表已核实法律授权，原任务保持未完成。
- [ ] 0.4 确认告警通道（飞书／Discord／Slack／通用 webhook）与接收人。
- [x] 0.5 复核 `docs/feature-ledger.md` 当前平台状态，把 macOS／Windows／Linux／Android TV 的“可用／预览”标签写进下载页。

## 1. 静态站骨架与边界

- [x] 1.1 新建 `apps/site` workspace 包，锁定 `astro@7.4.14`、`@astrojs/solid-js@8.0.0`、`solid-js@2.0.4`、`@solidjs/web@2.0.4`、`@astrojs/check@0.9.12`、`typescript@6.0.3`；不安装 `@astrojs/node`，不使用 server islands。
- [x] 1.2 配置 `site` 与 `base`：项目站路径和自定义域根路径都能构建；站内链接用 `BASE_URL`；本地 `dev:site` 与 `build:site` 都验证。
- [x] 1.3 添加站点边界测试：禁止导入 `nsh`、`@hongguo/app`、`@hongguo/ui`、`@hongguo/core-client`、`packages/contracts` 和 Rust 产物。
- [x] 1.4 添加根脚本 `dev:site`、`check:site`、`build:site`、`test:site`；接入根 `verify`；新增独立 CI job。
- [x] 1.5 建立站点 token：从 `packages/ui/theme.json` 只读映射品牌色；站点排版／状态色／布局常量集中在 `tokens.css`。
- [x] 1.6 实现共享布局、页头、页脚、主题切换、跳过链接、404；390／768／1024／1440 无横向溢出，键盘焦点可见。

## 2. 构建时下载真相

- [x] 2.1 实现 `apps/site/scripts/fetch-releases.mjs`：抓取并校验 `latest.json` / `tv-latest.json`，拒绝错应用 ID、非 HTTPS／非本仓库 URL、坏 SHA256、非正大小、非法平台键和两端版本不一致。
- [x] 2.2 写入 `src/data/releases.json` 和 `public/api/releases.json`；构建失败退出非零；fixture 覆盖 200／500／超时／坏 schema。
- [x] 2.3 实现下载页静态 HTML：版本、平台、大小、SHA256、每平台直接下载链接；平台选择用 Solid 渐进增强，JS 关闭仍可下载。
- [x] 2.4 实现安装说明、SHA256 复制、`SHA256SUMS`／`release.json` 链接、“构建于”时间和版本可能过期的边界说明。
- [x] 2.5 用真实 `v0.1.6` 清单核对四个平台；fixture 覆盖坏清单、缺平台、版本不一致和构建失败。
- [x] 2.6 编写 Pages 重建触发：每日定时、`workflow_dispatch`、release publish 后的 `workflow_run`／`repository_dispatch`。

## 3. core 诊断入口

- [x] 3.1 在 `crates/core` 新增诊断模块和公开入口，复用 `CatalogClient`、playback provider/model 和媒体读取；不复制 URL、签名或解析。
- [x] 3.2 实现真实流程：`search_discovery` → `feed`/`rankings` → `detail` 取未锁定 `Episode.video_id` → playback provider 取模型 → 选择 representation。
- [x] 3.3 实现媒体 Range 检查：`Range: bytes=0-65535`（可配置），验证 206/200、content-type、非空字节；记录 codec/quality/字节数；不下载整片、不落媒体、不返回 URL/key。
- [x] 3.4 实现步骤报告：id、outcome、latency、http_status、error_code、有限元数据；错误分类 `timeout/http_status/empty/invalid_type/unsupported_media/transport`。
- [x] 3.5 实现 GitHub 清单检查：取 `latest.json`/`tv-latest.json` 并校验结构；或复用站点构建校验器，避免两套逻辑。
- [x] 3.6 添加 fixture 测试：内容/目录/详情/播放模型/Range 成功、404/500、超时、空段、错误 content-type；断言不落媒体、不泄漏 URL/key/device id。
  - 2026-12-20：`crates/diagnostic/src/tests.rs` 4 个 fixture 测试覆盖完整成功步骤、内容站 404/500、目录 500、详情超时、空目录、锁定集、播放超时／空源／不支持媒体／无效媒体／传输失败；断言报告只含有限步骤与媒体摘要，不泄漏 URL、key、device id。顺带修复播放步骤质量标签重复 `P`（`720PP`）问题。
- [x] 3.7 记录“媒体段可获取 ≠ 解码播放”；诊断报告不包含播放成功声明。

## 4. VPS 状态服务

- [x] 4.1 新建 `services/status` Rust crate，加入 Cargo workspace；依赖 `hongguo-core`、`axum`、`tokio`、`rusqlite`、`serde`、`utoipa`；跑通最小 HTTP server。
- [x] 4.2 实现配置：`HOST`、`PORT`、`DATA_DIR`、`VANTAGE_ID`、`VANTAGE_LABEL`、`OPERATOR_USER`／`OPERATOR_PASSWORD`、`SESSION_TTL_SECONDS`／`SESSION_COOKIE_SECURE`、`ALERT_*`、`ADMIN_TOKEN`、`MCP_*`；`SITE_ORIGIN` 仅为可选额外浏览器消费者，`.env.example` 只放占位符。
- [x] 4.3 实现调度器：每 60s 一轮、单轮不重叠、`SIGTERM` 排空、失败有界退避；记录 heartbeat。
- [x] 4.4 实现 SQLite schema／migrations：`runs`、`steps`、`component_states`、`incidents`、`incident_updates`、`rollups`、`maintenance_windows`；WAL、busy timeout、保留清理。
- [x] 4.5 实现状态机：连续 2 次 partial → degraded；3 次 fail → outage；2 次 pass 恢复；2.5 周期无结果 → no_data；维护窗口。
- [x] 4.6 实现 `/login` 表单与 Rust/Askama 登录页、根路径运维页、`/status`／`/status/` 兼容跳转、`GET /api/status.json`、`GET /api/history.json`、`GET /api/incidents.json`、`/healthz`、`/readyz`；页面与状态 JSON 由会话登录保护，脚本可用 Basic，通用静态资源公开，探针公开，JSON 有界并支持 ETag。
- [x] 4.7 实现事件与告警：自动开启/升级/恢复、30 分钟合并、10 分钟冷却、维护静默；webhook 失败不回滚状态。
- [x] 4.8 实现每日 SQLite 在线备份与 14 天保留、独立端口恢复演练；日志、数据库、API 与 MCP 不含 URL/key/media 字节。异地备份保留为部署增强，不冒充已完成。
- [x] 4.9 fixture/集成测试：调度单轮不重叠、SQLite 写入/rollup、状态机、CORS、ETag、告警去重、`/readyz`。

## 5. 服务内嵌运维页

- [x] 5.1 用 Rust 原生 Askama 编译期模板实现服务根路径运维页：总体横幅（接口与媒体源正常/解码未验证、部分失败、数据过期）、步骤行、监控点、最后检查、失败类别、定时轮询刷新；转义模板变量。
- [x] 5.2 步骤行展示：内容站、目录接口、播放取源、媒体段、GitHub 分发；媒体段显示字节数/状态，并注明“解码/播放未验证”。
- [x] 5.3 实现 stale/不可达：数据过期显示未知，API 不可达显示“服务状态不可达”，不显示绿色。
- [x] 5.4 从官网首页、下载页、导航、页脚、构建变量和产物中移除所有状态入口与状态 API origin；官网只保留产品与下载。
- [x] 5.5 可访问性/响应式：结果不只靠颜色、轮询只在数据变化时更新、键盘历史导航、reduced motion；真实 Chromium 在 390/768/1024/1440 均无横向溢出且无 console error。
- [x] 5.6 无 JS：页面说明需要 JavaScript，给状态 JSON 链接，不显示伪造结果。
- [x] 5.7 历史条带：显示最近 7 天的真实 3 小时桶；hover/focus 保留目标状态色并压暗同行其他桶，提示明确本地时间偏移与桶内汇总状态；支持键盘方向键和触屏点按，不伪造无记录区间。

## 6. 部署

- [x] 6.1 新增 `.github/workflows/site.yml`：frozen install、release 校验、`check:site`、`build:site`、Pages 部署；PR 只构建。
- [x] 6.2 status 二进制作为 `release-publish.yml` 的 `status` job，构建 Linux x86_64 musl 全静态 release binary，随客户端 `v<version>` Release 一起发布；`install.sh` 从该 Release 拉取。
- [x] 6.3 编写 systemd unit：SQLite 数据目录、journald 日志、`SIGTERM` 排空；反向代理由 VPS 自行处理，不内置。
- [x] 6.4 配置工作站每 5 分钟轮询公网 `/readyz` 的外部监控，并完成停服务演练与恢复；边界是工作站关机时不工作，不冒充第三方 SaaS uptime。官网与下载不依赖状态服务。
- [x] 6.5 配置 SQLite 每日在线备份、14 天保留、完整性检查与独立恢复演练；确认媒体 URL/key/凭据不进入日志、数据库、API 或 MCP。
- [x] 6.6 更新 `docs/ARCHITECTURE.md`、`docs/ENGINEERING.md`、`docs/feature-ledger.md` 和功能台账；写清 VPS 监控点、媒体段验证边界和解码未验证。

## 7. 验收

- [x] 7.1 `pnpm check:site`、`pnpm build:site`、`pnpm test:site`、`pnpm test:status-web`、`pnpm test:tooling`、`cargo clippy -p hongguo-status --all-targets -- -D warnings`、`cargo test -p hongguo-status`、`pnpm fmt:check`、`pnpm lint` 全通过；保留实际输出。
- [x] 7.2 Rust core fixture：真实流程各步骤、Range 成功/失败、超时、空段、错误类型；确认不落媒体/URL/key。
  - 2026-12-20：`cargo test --locked -p hongguo-diagnostic` 4/4 通过；覆盖 3.6 所列各步骤／失败分类，媒体只返回 codec／quality／length／bytes 摘要，不落媒体、不返回 URL／key；同时验证报告 JSON 不含敏感哨兵值。
- [ ] 7.3 当前 VPS 部署连续 24h 真实检查：记录内容/目录/播放/媒体段结果、延迟、字节数、失败类别；不把一次成功写成“所有用户可用”。
- [ ] 7.4 故障演练：阻断一个上游目标验证事件/告警/恢复；停 VPS 验证 `/readyz` 与 `/status` 不可达；SQLite 恢复演练。
- [x] 7.6 从目标地区实际下载四个平台资产并核对 SHA256；记录安装边界，不把下载成功写成安装/播放通过。
  - 2026-12-20：本机 UTC+8 网络经 GitHub Release 下载 `v0.1.14` 的 macOS aarch64、Windows setup/zip、Linux x86_64 与 Android TV arm64 APK（另下载两份 manifest 与 SHA256SUMS）；全部 SHA256 与 `desktop-SHA256SUMS`／`tv-SHA256SUMS`／`latest.json`／`tv-latest.json` 一致，记录在 `artifacts/release-v0.1.14-verification.txt`。边界：仅下载与校验和；未独立核验出口 IP 地区，不宣称安装或播放通过。
- [x] 7.7 客户端实际播放验收单独记录；网页/canary 的媒体段检查不能替代解码与播放器验收。
  - 2026-12-20：客户端播放验收单独记录于功能台账「官网与状态服务」：当前工作区 native debug TV APK 在 API34 arm64 AVD 经真实 Xifan／Hema 上游通过 `providers` 25 项与强杀重启 `providers-resume` 16 项（真实搜索、详情、首集解码播放、暂停／seek、分层 Back、分源历史、重启续播；`artifacts/playback/native-business-tv/providers-*.log`、`native-providers-*.png`、`providers-manifest.json`）；真实红果播放失败未替代。Web harness 真实 Hema 播放与 TV 播放器四档矩阵见功能台账「历史、续播与观看统计」；当前 macOS 原生与正式 release APK 播放未验，网页／canary 媒体段不替代解码验收。

## 8. 上线

- [ ] 8.1 确认 VPS 地区/域名、证书、品牌授权、免责声明、LICENSE／THIRD_PARTY_NOTICES。
- [x] 8.2 分别部署 Pages 与状态服务，并检查首页、下载、无状态入口和四个平台下载链接。
  - 2026-12-23 只读复核：Site workflow `51247654090` 的 build／deploy 均成功，发布源码 `d25e7a1ab7f5d7e72cf8f5de04acd440a214672e`；线上首页／下载页无状态入口，旧 `/status/` 返回 404，`0.1.16` 的 macOS、Windows setup／zip、Linux 与 TV 共 5 个下载链接 HEAD 均返回 200；状态服务 `/readyz` 返回 200、运维根路径 303 到 `/login`。本次没有部署或触发 workflow，不代表品牌授权、24h 观察或安装／播放已验。原始证据与边界见[逐项复核报告](../2026-12-23-task-review.md)。
- [ ] 8.3 观察首个 24h 的误报率和延迟分布，按 p95 校准阈值；把校准值、VPS 地区和解码未验证写进功能台账。

## Implementation status (2026-12-15)

- `apps/site` 已移除 `/status`、`StatusLive`、状态库和状态测试；首页、下载页、导航与页脚不再出现“服务状态”，`PUBLIC_STATUS_API_URL` 及发布前变量检查已删除。`astro check`、页面测试 4/4、构建通过，`dist` 中没有状态路由、状态 origin 或状态链接。2026-12-15 当时的线上 GitHub Pages 仍是旧构建，因未获提交／推送授权，新官网尚未发布；这一发布缺口现已由 8.2 的 2026-12-23 只读线上证据关闭。
- `services/status` 运维页改用 Askama 编译期模板，HTML、CSS、JavaScript 与 favicon 都进入单一 musl 二进制；`/login` 使用同一 Rust 模板和会话 Cookie，替换浏览器原生 Basic 弹窗；`/status`、`/status/` 308 跳转 `/`。运维页与状态 JSON 需要会话或脚本 Basic；通用静态资源公开；`/healthz`、`/readyz` 公开；`/mcp` 保持独立 Bearer。
- 状态服务已部署到阿里云 Ubuntu 24.04：`https://status.example.invalid`、systemd active/enabled、监听 `127.0.0.1:8787`、OpenResty TLS/HTTP 301/HSTS。公网验收覆盖登录页、会话 Cookie、页面/API 鉴权、兼容跳转、探针、MCP Bearer、robots、CSP、`X-Robots-Tag`、`X-Frame-Options` 与同源资源。
- 真实 Chromium：登录后显示 6 个步骤和 336 个 7 天历史桶；深浅主题、键盘历史提示正常；390/768/1024/1440 固定视口无横向溢出；无外部资源、cookie 或 console error。此前真实检查为内容站、目录、详情、播放与媒体成功、GitHub 清单 `GITHUB_MANIFEST_TRANSPORT` 失败，当时服务保持 `degraded` 并记录 GitHub incident；2026-12-15 最终 MCP 复核为 `operational`、`stale=false`、`decode_verified=false`。状态会随每轮 canary 变化，一次复核不替代连续观察。
- Magpie 的 `hongguo-status` HTTP MCP 已同步给 Codex；真实调用 `get_status`、`list_checks`、`get_check`、`query_logs` 四个只读工具成功。MCP token 仅保存在 0600 的 Magpie library 与 VPS 环境文件中。
- SQLite 每日 03:20 在线备份、保留 14 天；本轮备份 `integrity_check=ok`、10 张表，独立端口恢复演练已通过。工作站 user timer 每 5 分钟检查公网 `/readyz`，停服时记录 502、恢复后回到 200；它不是第三方 SaaS，工作站关机时不工作。日志、数据库、API 与 MCP 审计未发现凭据、URL、签名或媒体字节。
- 门禁：`cargo test -p hongguo-status` 26/26、`pnpm test:status-web` 12/12、`pnpm test:site` 4/4、`pnpm test:tooling` 330 项（327 通过、0 失败、3 跳过）、站点 check/build、cargo clippy、fmt 与 lint 通过。
- 仍未验收：升级后连续 24 小时、第三方 SaaS uptime、异地备份、上游阻断到告警恢复的完整演练、Rust core 全失败 fixture、客户端实际播放，以及未获授权的 Pages 发布。没有 commit、push 或 release。
