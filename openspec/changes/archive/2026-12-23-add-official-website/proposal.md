# Proposal

## Why

有了 VPS，状态检查可以直接在固定网络上用真实 Rust 客户端代码请求接口、取播放模型并读取一小段媒体。网页端不需要再承担“我的网络”检测：它既读不到被 CORS 挡住的上游正文，也拿不到真实播放地址；保留它只会让页面出现两套结论和两套维护面。

首期只做维护者服务状态检测：VPS 每分钟检查内容站、目录接口、播放取源、媒体段和 GitHub 分发，由状态服务自己托管内部运维页。媒体段检查只证明源可取到字节，不证明解码/播放成功；真实播放仍由客户端验收。状态服务不面向产品用户，不在官网或客户端露出。

## What Changes

- 新增 `apps/site`：Astro 7 + Solid 2 静态站，部署 GitHub Pages，只提供首页、下载和 FAQ。
- 新增 `services/status`：Rust + Tokio + axum 的维护者状态服务，部署在用户提供的 VPS；每分钟调用真实 core 做一次服务检查，SQLite 保存历史，在同一二进制内提供内部运维页、JSON、事件、告警与 MCP。
- 新增 `crates/core` 诊断入口：用现有 `CatalogClient` 发现真实剧集/选集，用现有 playback provider 取播放模型，选择真实媒体地址并只读取一小段（Range）验证；不复制接口、签名或解析逻辑。
- 服务检查步骤：内容站、目录接口、播放取源、媒体段、GitHub 分发。媒体段验证只证明“源可取到字节”，不证明解码播放。
- 状态服务内嵌运维页展示 VPS 检查结果、步骤延迟、失败类别、监控点、最后检查时间和数据过期状态；数据过期/服务不可达时显示未知，不把缓存当正常。
- 删除浏览器“我的网络”检测：不做 CORS 目标清单、不在浏览器请求上游、不保留 `/check` 页面。运维页同源消费状态 API。
- 站点与 NSH 客户端包隔离；VPS 服务不导入 Astro。不引入 Cloudflare Worker、Vercel Function、D1、Durable Object 或托管 Cron。

## Capabilities

### New Capabilities

- `official-site`: 静态官网、构建时下载真相、平台边界、可访问性与安全约束。
- `service-status`: VPS 上的真实接口/媒体检查、状态机、历史、事件与告警。

### Modified Capabilities

无。客户端现有功能、设计 token 和发行流程不改变。

## Impact

- 新增 `apps/site` workspace 包：Astro/Solid 站点依赖；不安装 `@astrojs/node`。
- 新增 `services/status` Rust crate：`hongguo-core`、`axum`、`tokio`、`rusqlite`、`serde`、`utoipa`；加入 Cargo workspace。
- `crates/core` 新增诊断模块和公开入口；不新增浏览器目标生成物。
- 新增根脚本 `dev:site`、`check:site`、`build:site`、`test:site`；status 服务继续使用直接的 `cargo run/check/test -p hongguo-status`。新增独立 CI job。
- 新增 VPS 部署物：systemd unit、内置维护者登录会话、反向代理 TLS、SQLite 数据目录、在线备份与外部 uptime；域名由用户提供。
- 新增 GitHub Pages 部署 workflow；官网不读取、不嵌入、不链接内部状态服务。
- 更新 `docs/ARCHITECTURE.md`、`docs/ENGINEERING.md`、`docs/feature-ledger.md` 和功能台账；实施前不写成已完成。

## Out of Scope

- 不做浏览器“我的网络”检测、CORS 目标清单或 `/check` 页面。
- 不在浏览器里复现完整客户端协议；真实接口和媒体只由 VPS/客户端检查。
- 不证明视频解码或实际播放成功；媒体段检查只证明源可取到字节，真实播放由客户端验收。
- 不把状态页做成用户功能、官网页面、客户端入口或可发现的公开页面。
- 不做多区域探测；首期只有用户提供的 VPS 一个监控点，页面标注实际地区。
- 不做全局高可用/多副本；单 VPS + 外部 uptime + 备份。
- 不代理或镜像安装包；不绕过 CORS；不上传用户数据。
- 不重新设计品牌资产；未确认授权时只用文字字标。
