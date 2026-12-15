# Proposal

## Why

旧官网搜索接口已返回 HTTP 444，客户端搜索无法再依赖网页来源。注册匿名 App 搜索在同一网络可达并能返回短剧、续页游标和剧集详情，因此把产品搜索切换到 App，同时保留官网路径仅作诊断。

## What Changes

- 搜索默认改为固定端点的匿名注册 App 请求，带完整 v5 签名头；不使用账号、Cookie 或持久身份。
- 响应只接受 `tab_type=11` 的普通 `1004` 短剧，过滤 `1003` 创作者合集和其它内容族；19 位 ID 保持字符串并做跨行去重。
- 续页使用受版本约束的不透明游标，包含查询词、`search_id`、`passback` 与 `next_offset`；首屏、翻页、失败重试和取消都绑定同一查询来源。
- **BREAKING** `source` 缺省从官网改为 App；`source=web` 只在显式诊断时可用，App 续页不再接受单独的 `offset`。
- 更新 HTTP/native 契约、UI 状态、离线夹具、真实探针、契约说明和第三方声明。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `catalog-query`: 匿名分页搜索从官网页面改为 App 来源，增加不透明游标、内容族过滤和固定端点传输约束。
- `search-continuation`: 搜索结果追加从官网 offset 改为 App 不透明游标，保留失败恢复、去重和生命周期取消语义。

## Impact

影响 `crates/core` 的目录与签名实现、HTTP/native 搜索参数、共享 App 搜索状态、契约夹具、OpenAPI/TypeScript 生成物、验收文档与第三方声明。无新依赖、账号或持久身份；媒体播放、账号搜索和物理设备验收不在本变更内。
