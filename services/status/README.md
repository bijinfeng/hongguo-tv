# 服务状态服务

只读的 VPS 状态服务：每 60 秒调用 `hongguo-core` 的真实目录/播放代码检查接口，读取一小段媒体，写入 SQLite，并通过 JSON/SSE 提供给静态站。

## 运行

```sh
cp .env.example .env
cargo run -p hongguo-status
```

必需配置：`DATA_DIR`、`PORT`、`SITE_ORIGIN`。`SITE_ORIGIN` 是逗号分隔的 CORS allowlist；`VANTAGE_LABEL` 是页面展示的监控点名称。不要提交 `.env` 或 `data/`。

## 部署

服务独立于客户端发布，不随客户端 Release 一起走。TLS、反向代理和公网 origin 由 VPS 自行处理，本仓库只提供静态二进制、systemd unit 与幂等安装脚本。

VPS 前提：二进制是 musl 全静态，不需要 Rust，也不受 glibc 版本限制；但需要 `ca-certificates`（Linux 下 reqwest 经系统信任库校验证书，缺失时上游 HTTPS 检查会失败）和 systemd。不需要 OpenSSL、系统 SQLite 或 Node。

1. 在仓库设置里创建 `status-release` environment（发布需要审批）。
2. 触发 **Publish status service** workflow，填入确切的 `master` SHA；它构建静态二进制并发布 `status-v<version>` Release（`--latest=false`，不影响客户端 Release），同时留存同内容的 workflow artifact 供查看。
3. 在 VPS 上装一条命令即可，首次安装与后续更新是同一条（幂等）。脚本按 Release 的 SHA256 校验归档，首次运行创建服务用户、unit 与 `/etc/hongguo-status/status.env`（不覆盖已有文件），之后只替换二进制；启动后轮询 `/readyz`，没起来就回滚上一版：

```sh
curl -fsSL https://raw.githubusercontent.com/bijinfeng/hongguo-tv/master/services/status/deploy/install.sh -o /tmp/hongguo-status-install.sh
sudo sh /tmp/hongguo-status-install.sh <version>
```

4. 首次安装后编辑 `/etc/hongguo-status/status.env` 的 `SITE_ORIGIN`（站点 origin，即 `PUBLIC_STATUS_API_URL` 对应的 CORS allowlist）与 `VANTAGE_LABEL`（页面显示的监控点名称），然后 `systemctl restart hongguo-status`。`DATA_DIR` 由 unit 设为 `/var/lib/hongguo-status`，SQLite 与 canary 状态都在这里，需要纳入备份；不要在 env 文件里覆盖它。
5. 用外部 uptime 轮询 `/readyz`；服务不宣称能告警自己的死亡。
6. 若在服务前放反向代理，`/api/status/stream`（SSE）必须关闭缓冲并透传，否则实时推送会延迟。

## 接口

- `GET /api/status.json`
- `GET /api/incidents.json`（首期空列表）
- `GET /api/status/stream`（SSE）
- `GET /healthz`、`GET /readyz`

## 边界

媒体检查只读取 `Range` 小段并验证字节/类型，不证明解码或实际播放成功；完整播放由客户端验收。检查结果代表 VPS 所在网络，不代表中国大陆或所有用户。媒体 URL、key、device id 和响应正文不进入数据库、API 或日志。
