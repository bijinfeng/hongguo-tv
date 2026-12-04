# 服务状态服务

只读的 VPS 状态服务：每 60 秒调用 `hongguo-core` 的真实目录/播放代码检查接口，读取一小段媒体，写入 SQLite，并通过 JSON/SSE 提供给静态站。

## 运行

```sh
cp .env.example .env
cargo run -p hongguo-status
```

必需配置：`DATA_DIR`、`PORT`、`SITE_ORIGIN`。`SITE_ORIGIN` 是逗号分隔的 CORS allowlist；`VANTAGE_LABEL` 是页面展示的监控点名称。不要提交 `.env` 或 `data/`。

## 接口

- `GET /api/status.json`
- `GET /api/incidents.json`（首期空列表）
- `GET /api/status/stream`（SSE）
- `GET /healthz`、`GET /readyz`

## 边界

媒体检查只读取 `Range` 小段并验证字节/类型，不证明解码或实际播放成功；完整播放由客户端验收。检查结果代表 VPS 所在网络，不代表中国大陆或所有用户。媒体 URL、key、device id 和响应正文不进入数据库、API 或日志。
