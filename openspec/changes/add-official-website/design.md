# Design

## Context

用户提供一台 VPS，要求检查“接口能不能正常响应、视频源能不能播放”。检查由 VPS 承担，网页只展示结果：

- **服务检查（VPS）**：在固定网络上用真实 Rust 客户端代码请求内容站、目录接口、播放取源，取真实播放模型并读取一小段媒体。它能回答“接口是否正常、媒体源是否可取”，不能证明解码播放，也不代表每个用户。

CORS 实测（2026-12-03，`Origin: https://example.com`）：

| 目标                         | CORS                             | 浏览器能力                |
| ---------------------------- | -------------------------------- | ------------------------- |
| `api.github.com`             | `Access-Control-Allow-Origin: *` | 可读状态、JSON、延迟      |
| `p3-novel.byteimg.com`       | `Access-Control-Allow-Origin: *` | 可读状态、延迟            |
| `hongguoduanju.com`          | 无 CORS 头                       | 只能 `no-cors` 测网络可达 |
| `api5-normal-lq.fqnovel.com` | 无 CORS 头                       | 只能测网络可达            |
| 播放网关                     | 无 CORS 头                       | 只能测网络可达            |

因此：**接口正文和真实媒体只能由 VPS 上的 Rust canary 检查；网页只展示 VPS 结果，不再做浏览器“我的网络”检测。**

## Goals / Non-Goals

**Goals:**

- VPS 每分钟用真实 `CatalogClient` / playback provider 检查内容站、目录、播放取源和媒体段。
- 媒体检查只取小段 Range，验证状态/类型/字节，不下载整片、不落库、不宣称解码通过。
- 状态页展示检查步骤、延迟、失败类别、监控点、最后检查时间和数据过期状态。
- 下载页继续从签名清单构建，静态站部署 GitHub Pages；状态 API 独立部署在 VPS。
- 状态服务单进程、SQLite、告警、备份、外部 uptime；不引入 Cloudflare/Vercel/D1/DO。

**Non-Goals:**

- 不证明视频解码/实际播放成功；这只能在客户端验收。
- 不在浏览器复现完整客户端协议或绕过 CORS。
- 不做多区域探测；首期只有一个 VPS 监控点，页面标注实际地区。
- 不做多副本高可用；单 VPS + 外部 uptime + SQLite 备份。
- 不代理/镜像安装包，不上传浏览器诊断结果。

## Architecture

```mermaid
flowchart LR
  Browser[访客浏览器] -->|静态页| Pages[GitHub Pages]
  Pages --> StatusPage[服务状态页]
  StatusPage -->|JSON 轮询| API[VPS 状态 API]
  Browser -->|直链下载| GitHub[GitHub Releases]

  Build[Pages 构建] -->|校验 latest.json / tv-latest.json| GitHub

  Scheduler[VPS 调度器 每 60s] --> Canary[Rust canary]
  Canary -->|CatalogClient| Content[内容站 / 目录接口]
  Canary -->|PlaybackClient| Playback[播放取源]
  Canary -->|Range 小段| Media[媒体源]
  Canary -->|清单校验| GitHub
  Canary --> DB[(SQLite)]
  DB --> API
  Scheduler -->|告警| Webhook[Webhook]
  Uptime[外部 uptime] -->|/readyz| API
```

- `apps/site`：静态 Astro + Solid，GitHub Pages。`/status` 展示 VPS 检查；不再提供浏览器网络检测。
- `services/status`：Rust + Tokio + axum + rusqlite + `hongguo-core`。唯一 VPS 进程；调度、检查、SQLite、API、告警。
- `crates/core`：新增诊断入口，复用现有 `CatalogClient`、playback provider/model、媒体读取；不复制上游请求路径。

## Decisions

### 1. 只做 VPS 服务状态，不做浏览器网络检测

- `/status` 的数据来自 VPS canary，代表 VPS 所在网络；页面写“监控点：<配置的 VPS 地区>”，不写成“全国/所有用户”。
- 删除浏览器 `/check`、CORS 目标清单和“我的网络”结果；网页不再向上游发检测请求，只读 VPS API。
- VPS 正常不代表某个用户网络正常；页面明确写“媒体段可验证源可用，解码/实际播放未验证；完整播放需客户端验收”。

### 2. Rust canary 复用真实客户端代码

`crates/core` 新增诊断入口（例如 `diagnostic::run`），在 core 内部完成：

1. **内容站**：`CatalogClient::search_discovery()` 读取真实公开页面并解析。
2. **目录接口**：`CatalogClient::feed(FeedQuery::default())` 或 `rankings` 取真实列表。
3. **详情/选集**：从列表选一个真实 `series_id`，`CatalogClient::detail` 取 `Episode.video_id`；只选可播放、未锁定的集。
4. **播放取源**：用 `PlaybackClient` 的现有 provider 取播放模型，选择真实 representation；复用现有签名、身份和解析。
5. **媒体段**：对选中媒体 URL 发 `Range: bytes=0-65535`（或配置的更小范围），验证 2xx/206、content-type、非空字节；可以记录 codec/quality/字节数，但不保存媒体、不下载整片。
6. **GitHub 分发**：取 `latest.json`/`tv-latest.json` 并校验结构与资产；可复用站点构建的校验逻辑或一个独立的小校验器。

- 诊断入口只返回步骤结果和有限元数据（状态、延迟、HTTP 状态、错误类别、codec、quality、字节数），不返回 URL、key、device id、Cookie 或正文。
- 如果上游返回结构变化，core 的解析/请求代码改变，canary 自动跟随；不需要维护第二套 probe。
- 诊断入口需要 `test-support`/fixture 模式，测试时只连 loopback fixture，不访问真实上游。

### 3. 媒体检查只说“源可取到字节”

- `Range` 成功只证明媒体源对 VPS 可达并返回字节；不证明容器完整、解码器支持或播放器成功。
- 页面文案固定为“媒体段可获取”，并注明“解码/实际播放未验证；请在客户端播放验收”。
- 失败分类：`timeout`、`http_status`、`empty`、`invalid_type`、`unsupported_media`、`transport`；不把失败归因为单一上游根因。
- 不下载完整视频、不持久化媒体、不把媒体 URL 写入日志/数据库/API。

### 4. 状态服务是单进程 Rust + SQLite

- `services/status` 使用 Tokio + axum；调度循环每 60s 跑一次 canary，单轮不重叠，`SIGTERM` 排空。
- SQLite（rusqlite）存 `runs`、`steps`、`component_states`、`incidents`、`incident_updates`、`rollups`、`maintenance_windows`；当前快照从内存/DB 读取。
- 原始检查保留 14 天，5 分钟 rollup 90 天，事件 2 年；每日 `.backup`，上线前做恢复演练。
- 单副本；多副本前必须把调度迁出进程。
- 历史/事件/维护可选；首期至少保留 current snapshot、最近 runs 和失败步骤，避免页面只有一次结果。

### 5. API

- `GET /api/status.json`：schemaVersion、generatedAt、stale、vantage（id/label）、overall、steps/components、uptime、lastRuns、incidents。
- `GET /api/incidents.json?days=90`。
- `/healthz`：进程存活；`/readyz`：SQLite 可写、调度心跳、最近成功检查。
- CORS allowlist 只允许 Pages origin 和本地开发 origin；`Vary: Origin`；不启用 credentials。
- JSON 缓存 10–15s，ETag。公开 read-only；手工事件/维护需要 `ADMIN_TOKEN`，不开放后台 UI。

### 6. 状态机与过期表达

- `operational`、`degraded`、`outage`、`no_data`、`maintenance`。
- 连续 2 次 partial/延迟越线 → degraded；连续 3 次 fail → outage；连续 2 次 pass → operational；2.5 个周期无结果 → no_data；监控心跳过期 → 页面整体 stale/unknown。
- 步骤部分失败（例如接口正常但媒体段失败）→ 该组件 degraded，不把整个服务写成 outage，除非核心步骤连续失败。
- 总体：任一核心接口 outage → outage；媒体段失败 → degraded（如果接口正常）；数据过期 → unknown。
- 页面不显示“所有服务正常”如果媒体段未验证解码；最多显示“接口与媒体源正常（解码未验证）”。

### 7. 页面与视觉

- `/status`：
  - 总体横幅：“接口与媒体源正常（解码未验证）” / “部分检查失败” / “数据过期”。
  - 步骤行：内容站、目录接口、播放取源、媒体段、GitHub 分发；显示状态、延迟、HTTP/字节数/错误类别。
  - 监控点、最后检查、下次检查、数据新鲜度；最近事件/历史可选。
  - 历史条带固定显示最近 7 天，每个时间桶为 3 小时；复用 `/api/history.json` 的 56 个时间槽，逐格显示 API 返回的真实汇总状态或空值，不改 API 或探测周期。没有记录的桶保持“无数据”，不回填或推测部署前的状态。
  - 指针悬停或键盘聚焦时间桶时，该桶保留原状态色，同一服务行的其他桶压暗，其他行不变；锚定提示显示本地时间及 UTC 偏移、桶内汇总状态。`null` 表示暂无历史记录，`no_data` 表示有检查但该步骤没有可用结果；状态按桶内最差结果显示，不伪称单次探测时间或延迟。触屏点按显示同一提示。
  - 每条时间带提供一个键盘停靠点，左右方向键浏览桶，Home/End 到首尾；离开该行后清除聚焦态，提示不遮挡相邻行。
  - 说明：“媒体段可获取不等于可播放；完整播放需客户端验收。”
- 页面共享站点 token、页头页脚、深浅主题、响应式；结果不只靠颜色。
- 下载页/首页入口统一为“查看服务状态”；不再提供“检测我的网络”。

### 8. 部署与运维

- VPS：Rust release binary + systemd unit（或 Docker compose），Caddy 反代 TLS；SQLite 数据目录；`/data` 持久化。
- 环境变量：`SITE_ORIGIN`、`VANTAGE_ID`、`VANTAGE_LABEL`、`PORT`、`DATA_DIR`、`ALERT_PROVIDER`、`ALERT_WEBHOOK_URL`、`ADMIN_TOKEN`。`.env.example` 只放占位符。
- 站点构建：`SITE_URL`、`BASE_PATH`、`PUBLIC_STATUS_API_URL`；`PUBLIC_STATUS_API_URL` 必须是 VPS 状态 API 的绝对 origin，并与服务的 `SITE_ORIGIN` allowlist 对应。
- 发布：GitHub Actions 构建 Linux x86_64 二进制/镜像，`workflow_dispatch` + environment approval；上传固定 SHA 产物，VPS 拉取/重启，检查 `/readyz`，失败回滚上一版。
- 外部 uptime 每分钟检查 `/readyz`；调度器每轮向 dead-man URL 发心跳；SQLite 每日备份到对象存储或 VPS 外目录；备份恢复演练。
- 站点仍在 GitHub Pages；CORS 经 Caddy 配置；状态 API 与站点独立失效。
- 监控点由 `VANTAGE_LABEL` 配置（例如“VPS · 香港”），不自动推断城市；VPS 迁移时更新配置并记录。

### 9. 测试与验收

- Rust core 诊断：fixture 覆盖内容/目录/详情/播放模型/媒体 Range 成功、404/500、超时、空段、错误 content-type；断言不落媒体、不泄漏 URL/key。
- 状态服务：调度单轮不重叠、SQLite 写入/rollup/保留、状态机、CORS、ETag、告警去重、`/readyz`。
- 站点：`astro check/build`；下载构建校验；状态页轮询与过期/不可达状态；无横向溢出、无 console error。
- 真实验收：VPS 连续 24h 检查；记录实际 API 状态、媒体段字节、延迟、失败；断网/停服务验证 stale 和 `/readyz`；从目标地区下载客户端。
- 解码/播放：明确未由网页/canary 验证，需客户端实际播放；记录为“已实现待客户端验收”。

## Visual Design

站点视觉沿用已确认的官网方向：品牌橙 `#fa7705`、系统字体、深色 `#08090a`/`#101213` 与浅色 `#f7f7f4`/`#ffffff` 两套表面、细线分隔、4/8/12/16/24/32/40/48 间距、8/12/18/28/999 圆角；正文 16/1.75，元信息 13，标签 12。结果色只用于状态：ok `#3fb950`/`#1a7f37`，warn `#d29922`/`#9a6700`，down `#f85149`/`#cf222e`，nodata `#8b949e`/`#6e7781`。

- `/status`：总体横幅（limited 蓝表示“接口与媒体源正常、解码未验证”；amber 部分失败；gray 数据过期）→ 5 个步骤行（内容站、目录接口、播放取源、媒体段、GitHub 分发）→ 媒体段说明 → 方法/边界 → 演示切换。每行显示状态、延迟、方式标签和有限元数据；媒体段明确写“可获取 ≠ 可播放”。
- 页面共享页头/页脚/主题/响应式；390/768/1024/1440 无横向溢出；结果不只靠颜色；轮询只在数据变化时更新；减少动态时保持文字状态。
- 设计评审原型是 `红果官网-设计原型.html`（服务状态 + 下载 + FAQ），只作评审，不作为第二套生产实现；生产视觉以 `apps/site` 源码为准。

- **上游 v1 选集 ID 兼容（2026-12-04 已解决）**：真实 detail 的 `vid_list` 只给 `v1_...` 预览 ID，`PlaybackRequest` 只接受数字 ID。上游 #52 在 `CatalogClient::detail` 中用匿名 App 选集目录补全数字 `vid`，诊断已能继续到播放取源和媒体 Range；本次没有放宽 ID 校验。媒体段成功仍只代表源可取字节，解码与实际播放仍由客户端验收。

## Risks / Trade-offs

- **媒体段 ≠ 播放**：只证明源可取字节；解码、容器完整性和播放器兼容需客户端。页面必须写清楚。
- **VPS 单点**：VPS 故障会丢状态页；外部 uptime 和备份兜底；下载直链不依赖 VPS。
- **单一监控点**：只代表 VPS 网络，不代表中国大陆或所有用户；页面标注配置地区。
- **上游 ToS/版权**：只取小段 Range、低频、无账号、无持久化；不下载/分发内容；上线前核对条款。
- **接口变化**：canary 复用 core，core 变化会跟随；但真实上游结构变化仍可能让检查失败，需要更新 core 和测试。
- **秘密泄漏**：媒体 URL/key/device id 不进入 DB/API/日志；日志只保留结构化错误类别。
- **VPS 维护**：OS 补丁、证书、备份、磁盘；比无主机方案多一层运维，但换来了真实接口/媒体检查。

## Migration Plan

1. **P0 core 诊断**：`crates/core` 诊断入口 + fixture 测试；内容/目录/详情/播放模型/媒体 Range。
2. **P1 VPS 服务**：`services/status` axum/rusqlite/调度/API/告警；本地 fixture 跑通。
3. **P2 站点**：`apps/site` 静态页、下载构建校验、`/status` 展示；Pages 部署。
4. **P3 VPS 部署与验收**：systemd/Docker + Caddy + 备份 + 外部 uptime；24h 真实检查；客户端播放验收。

回滚：站点回滚上一版 Pages；VPS 回滚上一版二进制；SQLite 迁移向前兼容；媒体/检查结果不进入备份之外的持久内容。

## Open Questions

- VPS 地区/城市和域名；页面监控点标签。
- 是否保留 30/90 天历史与事件页，还是首期只看当前快照和最近 runs。
- 媒体 Range 大小（64KB 或更小）和超时；以实际上游响应为准。
- 是否把 GitHub 分发检查放在 canary 里，还是继续只在 Pages 构建时校验。
- 品牌授权、CSP 代理、告警通道。
