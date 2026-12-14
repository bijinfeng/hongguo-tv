# Tasks

## 0. 先确认再开工

- [ ] 0.1 确认 VPS：地区/城市、域名、系统、是否用 systemd 或 Docker，以及状态 API 的 origin（CORS allowlist）。
- [ ] 0.2 确认 GitHub Pages 地址：项目站 `https://<owner>.github.io/<repo>/`、用户站还是自有域名；确认 `site`／`base`。
- [ ] 0.3 确认应用图标的公开授权；未确认时生产构建只用文字字标，不把 `app-icon.png` 放进站点或社交分享图。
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
- [ ] 3.6 添加 fixture 测试：内容/目录/详情/播放模型/Range 成功、404/500、超时、空段、错误 content-type；断言不落媒体、不泄漏 URL/key/device id。
- [x] 3.7 记录“媒体段可获取 ≠ 解码播放”；诊断报告不包含播放成功声明。

## 4. VPS 状态服务

- [x] 4.1 新建 `services/status` Rust crate，加入 Cargo workspace；依赖 `hongguo-core`、`axum`、`tokio`、`rusqlite`、`serde`、`utoipa`；跑通最小 HTTP server。
- [x] 4.2 实现配置：`SITE_ORIGIN`、`VANTAGE_ID`、`VANTAGE_LABEL`、`PORT`、`DATA_DIR`、`ALERT_*`、`ADMIN_TOKEN`；`.env.example` 只放占位符。
- [x] 4.3 实现调度器：每 60s 一轮、单轮不重叠、`SIGTERM` 排空、失败有界退避；记录 heartbeat。
- [x] 4.4 实现 SQLite schema／migrations：`runs`、`steps`、`component_states`、`incidents`、`incident_updates`、`rollups`、`maintenance_windows`；WAL、busy timeout、保留清理。
- [x] 4.5 实现状态机：连续 2 次 partial → degraded；3 次 fail → outage；2 次 pass 恢复；2.5 周期无结果 → no_data；维护窗口。
- [x] 4.6 实现 `GET /api/status.json`、`GET /api/incidents.json`、`/healthz`、`/readyz`；JSON 有界、ETag、CORS allowlist、`Vary: Origin`。
- [x] 4.7 实现事件与告警：自动开启/升级/恢复、30 分钟合并、10 分钟冷却、维护静默；webhook 失败不回滚状态。
- [ ] 4.8 实现备份：每日 `.backup` 到 VPS 外目录或对象存储；上线前恢复演练；日志不含 URL/key/media 字节。
- [x] 4.9 fixture/集成测试：调度单轮不重叠、SQLite 写入/rollup、状态机、CORS、ETag、告警去重、`/readyz`。

## 5. 站点状态页

- [x] 5.1 实现 `/status` 页：总体横幅（接口与媒体源正常/解码未验证、部分失败、数据过期）、步骤行、监控点、最后检查、失败类别、定时轮询刷新。
- [x] 5.2 步骤行展示：内容站、目录接口、播放取源、媒体段、GitHub 分发；媒体段显示字节数/状态，并注明“解码/播放未验证”。
- [x] 5.3 实现 `/status` 的 stale/不可达：数据过期显示未知，API 不可达显示“服务检查不可达”，不显示绿色。
- [x] 5.4 更新首页/下载/FAQ 入口：统一“查看服务状态”；FAQ 解释 VPS 检查、媒体段不等于播放、数据过期含义。
- [ ] 5.5 可访问性/响应式：结果不只靠颜色、只在数据变化时更新、键盘、reduced motion、390/768/1024/1440 无溢出。
- [x] 5.6 无 JS：`/status` 说明需要 JavaScript，给下载页/API 链接，不显示伪造结果。
- [x] 5.7 历史条带：显示最近 7 天的真实 3 小时桶；hover/focus 保留目标状态色并压暗同行其他桶，提示明确本地时间偏移与桶内汇总状态；支持键盘方向键和触屏点按，不伪造无记录区间。

## 6. 部署

- [x] 6.1 新增 `.github/workflows/site.yml`：frozen install、release 校验、`check:site`、`build:site`、Pages 部署；PR 只构建。
- [x] 6.2 status 二进制作为 `release-publish.yml` 的 `status` job，构建 Linux x86_64 musl 全静态 release binary，随客户端 `v<version>` Release 一起发布；`install.sh` 从该 Release 拉取。
- [x] 6.3 编写 systemd unit：SQLite 数据目录、journald 日志、`SIGTERM` 排空；反向代理由 VPS 自行处理，不内置。
- [ ] 6.4 配置 CORS `SITE_ORIGIN`、外部 uptime `/readyz`、dead-man 心跳；做一次停服务演练，确认 Pages 仍可下载、`/status` 显示不可达。
- [ ] 6.5 配置 SQLite 备份与恢复演练；确认媒体 URL/key/凭据不进入日志、数据库或 API。
- [x] 6.6 更新 `docs/ARCHITECTURE.md`、`docs/ENGINEERING.md`、`docs/feature-ledger.md` 和功能台账；写清 VPS 监控点、媒体段验证边界和解码未验证。

## 7. 验收

- [x] 7.1 `pnpm check:site`、`pnpm build:site`、`pnpm test:site`、`cargo check -p hongguo-status`、`cargo test -p hongguo-status`、`pnpm verify` 全通过；保留实际输出。
- [ ] 7.2 Rust core fixture：真实流程各步骤、Range 成功/失败、超时、空段、错误类型；确认不落媒体/URL/key。
- [ ] 7.3 VPS staging 连续 24h 真实检查：记录内容/目录/播放/媒体段结果、延迟、字节数、失败类别；不把一次成功写成“所有用户可用”。
- [ ] 7.4 故障演练：阻断一个上游目标验证事件/告警/恢复；停 VPS 验证 `/readyz` 与 `/status` 不可达；SQLite 恢复演练。
- [ ] 7.6 从目标地区实际下载四个平台资产并核对 SHA256；记录安装边界，不把下载成功写成安装/播放通过。
- [ ] 7.7 客户端实际播放验收单独记录；网页/canary 的媒体段检查不能替代解码与播放器验收。

## 8. 上线

- [ ] 8.1 确认 VPS 地区/域名、证书、品牌授权、免责声明、LICENSE／THIRD_PARTY_NOTICES。
- [ ] 8.2 部署 Pages 与 VPS，检查首页、下载、`/status`、`/readyz` 和四个下载链接；失败回滚上一版。
- [ ] 8.3 观察首个 24h 的误报率和延迟分布，按 p95 校准阈值；把校准值、VPS 地区和解码未验证写进功能台账。

## Implementation status (2026-12-04)

- `apps/site` 静态骨架、首页、下载、服务状态、404 已实现；`astro check`、`astro build`、站点测试（3/3，含边界测试）通过。下载页与状态页在本地 1440/390 预览核对，状态页读取运行中服务的 JSON；构建时的状态 API 地址由 `PUBLIC_STATUS_API_URL` 配置。
- `.github/workflows/site.yml` 已加入：PR 只构建，`push` master／`workflow_dispatch`／每日定时／`Publish release` 完成后的 `workflow_run`／`repository_dispatch` 构建并部署 Pages。发布前校验已发布清单、`check:site`、`test:site`、`build:site` 已在本地按 workflow 的环境变量核对；权限按 job 分离（build 只读，deploy 才拿 `pages: write`）。尚未在真实 runner 运行：需先启用 Pages（source=GitHub Actions）并设置仓库变量 `PUBLIC_STATUS_API_URL`，`SITE_URL`／`BASE_PATH` 缺省按项目站推导。
- status 二进制随客户端一起发布：`release-publish.yml` 的 `status` job 加 `musl-tools` 构建 `x86_64-unknown-linux-musl` 全静态二进制（`ldd` 断言为静态，否则失败），打包二进制／unit／`install.sh`／`SOURCE`，与桌面包、TV APK 一起上传到同一个 `v<version>` Release。`install.sh` 首次安装与后续更新同一条命令：校验 SHA256、创建服务用户/unit/`/etc/hongguo-status/status.env`（不覆盖已有文件）、替换二进制、重启并轮询 `/readyz`，失败回滚上一版。反向代理不在仓库内，TLS／缓冲由 VPS 自行处理；musl 静态仍需 `ca-certificates`。`status-v0.1.6` 是独立发布的过渡产物（客户端 v0.1.6 已发布，无法再合并），从 v0.1.7 起 status 二进制随客户端 Release 一起发布。VPS 侧安装、CORS、外部 uptime 与备份仍待做（6.4／6.5）。
- `crates/core` 诊断入口已实现，复用 `CatalogClient`、playback provider/model、`MediaStore`；真实上游的内容站、目录 feed/detail、播放取源和媒体 Range 全部执行成功。GitHub 清单检查在状态服务内实现。
- `services/status` Rust 服务已可运行：SQLite runs、60 秒调度、CORS、ETag、`/healthz`、`/readyz`；单元测试通过，CORS/readiness 已本地手动验证。
- 上游 #52 已在 `CatalogClient::detail` 中合并匿名 App 选集目录，详情返回数字 `vid`；诊断不再停在 `INVALID_PLAYBACK_QUERY`。2026-12-04 真实运行：内容站、目录、详情（655 集）、播放取源（720P HEVC）、媒体段（64 KB Range）和 GitHub 清单均通过；`decodeVerified` 仍为 `false`，解码与实际播放未验证。
- 2026-12-14 本地实现：state machine、`steps`／`component_states`／`incidents`／`incident_updates`／`rollups`／`maintenance_windows`／`alert_deliveries`、维护窗口管理员接口、Feishu／Discord／Slack／webhook 告警、30 分钟 incident 合并和 10 分钟同组件同事件冷却已接入；`cargo test -p hongguo-status` 22/22、clippy、站点 check/test/build 和 `pnpm verify` 全量门禁通过。仍未验收：Rust core fixture 全失败分支、Pages 真实 runner 运行与启用、`release-publish.yml` 的 status job 随下次客户端发布真实运行、VPS 实际安装与 CORS／uptime／备份恢复、24h 真实巡检。
