# 服务状态服务

只读的 VPS 状态服务：每 60 秒调用 `hongguo-core` 的真实目录/播放代码检查接口，读取一小段媒体，写入 SQLite，并通过 JSON 提供给静态站。

## 运行

```sh
cp .env.example .env
cargo run -p hongguo-status
```

必需配置：`DATA_DIR`、`PORT`、`SITE_ORIGIN`。`SITE_ORIGIN` 是逗号分隔的 CORS allowlist；`VANTAGE_LABEL` 是页面展示的监控点名称。告警通道使用 `ALERT_PROVIDER`（`feishu`／`discord`／`slack`／`webhook`）和 HTTPS 的 `ALERT_WEBHOOK_URL`，两者都不设置时关闭告警；`ADMIN_TOKEN` 仅用于后续维护操作，不进入网页配置。不要提交 `.env` 或 `data/`。

`INTERVAL_SECONDS` 默认 60 秒；超过 2.5 个周期没有完成检查时，公开状态变为 `unknown`（stale）。`LATENCY_THRESHOLD_MS` 默认 5000，成功步骤超过该延迟按 `degraded` 处理。`STATUS_PAGE_URL` 用于告警里的状态页链接，缺省为第一个 `SITE_ORIGIN` 加 `/status/`。

## 部署

服务随客户端一起发布：每次 **Publish release** 会把 musl 全静态的 status 二进制和 `install.sh`、systemd unit 一起放进同一个 `v<version>` Release，与桌面端、TV APK 同版本号。TLS、反向代理和公网 origin 由 VPS 自行处理，本仓库只提供静态二进制、systemd unit 与幂等安装脚本。

VPS 前提：二进制是 musl 全静态，不需要 Rust，也不受 glibc 版本限制；但需要 `ca-certificates`（Linux 下 reqwest 经系统信任库校验证书，缺失时上游 HTTPS 检查会失败）和 systemd。不需要 OpenSSL、系统 SQLite 或 Node。

1. 触发 **Publish release** workflow，填入确切的 `master` SHA 与 `v<version>` tag；构建通过后 status 二进制作为同一 Release 的资产发布。
2. 在 VPS 上装一条命令即可，首次安装与后续更新是同一条（幂等）。脚本按 Release 的 SHA256 校验归档，首次运行创建服务用户、unit 与 `/etc/hongguo-status/status.env`（不覆盖已有文件），之后只替换二进制；启动后轮询 `/readyz`，没起来就回滚上一版：

```sh
curl -fsSL https://raw.githubusercontent.com/bijinfeng/hongguo-tv/master/services/status/deploy/install.sh -o /tmp/hongguo-status-install.sh
sudo sh /tmp/hongguo-status-install.sh <version>
```

3. 首次安装后编辑 `/etc/hongguo-status/status.env` 的 `SITE_ORIGIN`（站点 origin，即 `PUBLIC_STATUS_API_URL` 对应的 CORS allowlist）与 `VANTAGE_LABEL`（页面显示的监控点名称），然后 `systemctl restart hongguo-status`。`DATA_DIR` 由 unit 设为 `/var/lib/hongguo-status`，SQLite 与 canary 状态都在这里，需要纳入备份；不要在 env 文件里覆盖它。
4. 用外部 uptime 轮询 `/readyz`；服务不宣称能告警自己的死亡。

## 接口

- `GET /api/status.json`
- `GET /api/incidents.json?days=90`（1–90 天，最多 200 条；每条最多 50 个时间线更新）
- `GET /healthz`、`GET /readyz`
- `POST /api/admin/maintenance`、`DELETE /api/admin/maintenance/{id}`（仅在配置 `ADMIN_TOKEN` 时挂载，Bearer 鉴权）

状态机按步骤保存连续结果：单次失败先显示 `degraded`，连续 2 次失败确认事件，连续 3 次失败进入 `outage`；连续 2 次通过才恢复 `operational`。`skipped` 第一次显示 `no_data`，连续 2 次转为 `degraded`。媒体或分发步骤中断只把总体标为 `degraded`，核心内容/目录/播放步骤中断才标为 `outage`。

维护窗口内检查照常记录并计入 rollup，但总体显示 `maintenance`，不发送告警。维护窗口通过管理员接口创建：

```sh
curl -fsS -X POST https://status.example.com/api/admin/maintenance \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"startsAt":1767225600000,"endsAt":1767232800000,"note":"certificate renewal"}'
```

确认的状态变化会发送一次 webhook；同一组件、同一事件在 10 分钟内不重复发送。已恢复事件在 30 分钟内再次异常会合并回原 incident，而不是新建。webhook 失败只记录 `ALERT_DELIVERY_FAILED` 与投递结果，不回滚组件或 incident 状态。

SQLite 保存 `runs`、`steps`、`component_states`、`incidents`、`incident_updates`、`rollups`、`maintenance_windows` 和 `alert_deliveries`。原始检查与事件保留 14 天，5 分钟 rollup、维护窗口和告警投递记录保留 90 天；`/api/status.json` 的 `uptime` 从 rollup 计算，维护和无数据桶不计入分母。备份与恢复演练仍未实现，不能宣称可恢复。

## 边界

媒体检查只读取 `Range` 小段并验证字节/类型，不证明解码或实际播放成功；完整播放由客户端验收。检查结果代表 VPS 所在网络，不代表中国大陆或所有用户。媒体 URL、key、device id 和响应正文不进入数据库、API 或日志。

## Agent / MCP

服务使用官方 [`rmcp` 3.13.0](https://github.com/modelcontextprotocol/rust-sdk)，在同一二进制中提供 Streamable HTTP `/mcp`。默认关闭；公开站点 API 保持公开且独立。MCP 只读，不会启动检查、执行 SQL/系统命令或修改配置。

在 `/etc/hongguo-status/status.env` 中增加：

```dotenv
MCP_TOKEN=<用 openssl rand -hex 32 生成的独立秘密>
MCP_HOSTS=status.example.com,localhost,127.0.0.1
# 只有浏览器客户端发送 Origin 时才需要；使用精确 origin，不带尾部斜线。
# MCP_ORIGINS=https://agent.example.com
```

`MCP_TOKEN` 必须为 32–256 个不含空格的可见 ASCII 字符；留空会使启动失败，关闭时应删除这项。`MCP_HOSTS` 限定 Host，默认只接受 loopback；反向代理必须保留配置允许的 Host。`MCP_ORIGINS` 为空时拒绝所有携带 Origin 的请求，不带 Origin 的 agent 仍可使用。每次请求都校验凭证，浏览器 CORS allowlist 不替代鉴权。

重启服务后，将支持自定义请求头的 MCP 客户端配置为：

```text
Transport: Streamable HTTP
URL: https://status.example.com/mcp
Authorization: Bearer <MCP_TOKEN>
```

公网连接的 HTTPS 由 VPS 反向代理终止；不要将 token 放进 URL、公开网站配置或 Git。此端点使用运维配置的 Bearer 凭证，不提供交互 OAuth 登录。仅支持 OAuth 的客户端不能直接使用此配置。删除 token 后重启即可关闭端点；轮换 token 后客户端更新凭证。

| 工具          | 参数与结果                                                                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `get_status`  | 无参数；返回当前结果、freshness、监控点、版本/build、实例、数据库可读性；无数据为 `no_data`，过期为 `unknown`。`decode_verified=false`。 |
| `list_checks` | 可选 `since_ms`、`until_ms`、`limit`、`cursor`、`step`、`outcome`；按 id 降序返回检查与步骤，包含中断/未完成的轮次。                     |
| `get_check`   | 必需正整数 `run_id`；返回单轮结果、耗时、HTTP 状态与稳定错误码。不存在或已过期返回 `CHECK_NOT_FOUND`。                                   |
| `query_logs`  | 同样的时间与分页参数，可选精确 `level`（info/warn/error）和 `run_id`；读取 status 自己的结构化事件。                                     |

建议流程：`get_status` → `list_checks({"step":"media","outcome":"failed","limit":10})` → `get_check({"run_id":123})` → `query_logs({"run_id":123})`。步骤名为 content-site、catalog-feed、catalog-detail、playback、media、github；outcome 为 ok、failed、skipped，并且与 step 匹配同一步骤。

时间参数为 Unix 毫秒，窗口最多 14 天，截止时间不能在未来。默认最近 14 天/50 条，上限 200 条；继续翻页须保留原筛选和返回的 `until_ms`，将 `next_cursor` 原样传为 `cursor`，为空则结束。单次输入上限 16 KiB，工具结果上限 256 KiB，最多 8 个并行查询，SQL 执行预算约 2 秒（锁等待另有 SQLite 5 秒 busy timeout）。超限、数据库故障与无记录均返回错误，不伪装为空历史。

逐轮检查的 `run_id` 是 SQLite 持久 ID；对应事件携带同一个 ID，以及 `build_id`、`instance_id` 和 `request_id`。事件记录启动/停止、轮次开始/完成、步骤结果和初始化/存储失败；以稳定 code 表示消息，不复制上游 detail、原始错误、URL 或正文。检查与事件保留 14 天，事件另有最多 150,000 个 ID 范围的容量限制，可能更早淘汰；每轮启动与成功提交时清理。旧数据库自动兼容迁移，旧检查可查询，旧日志不会补造；回滚旧二进制可忽略新增表/列。

`query_logs` **不读取 journald**，也不依赖 MCP Logging 通知。启动前失败、存储故障和系统级问题仍查看：

```sh
sudo journalctl -u hongguo-status -n 100 --no-pager
```

Agent 的定时巡检需要客户端调度；服务自身退出时 MCP 同样不可达，仍需独立外部 uptime。状态代表 VPS 监控点，媒体段读取不证明完整播放或解码成功。
