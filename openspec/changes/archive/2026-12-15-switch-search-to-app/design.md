# Design

## Source selection

产品搜索固定调用 `https://api5-normal-sinfonlinea.fqnovel.com/reading/bookapi/search/tab/v`，参数使用 `tab_type=11` 与 `count=20`。来源在服务端校验，客户端只能传 `app` 或显式的 `web` 诊断值，不能提交任意上游地址。旧官网 `/api/search/result` 已返回 HTTP 444，因此不保留自动回退；失败时直接返回结构化错误。

匿名身份复用播放链路已有的实例内设备注册缓存，只使用合成设备参数，不发送账号 Cookie、Authorization 头或本地搜索历史，也不把身份写入磁盘。每次请求复用同一匿名身份和固定版本参数，保证续页 `search_id` 属于同一会话。

## Signing and bounds

搜索签名复用现有 v5 原语，新增 `sign_search` 强制选择 variant-12 分支，并发送 `x-khronos`、`x-ss-req-ticket`、`x-helios`、`x-ladon`、`x-argus`、`x-gorgon`、`x-medusa`。单次请求 5 秒、整体 12 秒；只有 200 空响应在截止时间内最多重试两次，传输、读取、5xx 和验证失败不自动重放。响应按现有 4 MiB 上限读取。

## Cursor

App 续页不使用调用方计算的页码或 offset。服务端把版本、查询词、`search_id`、`passback` 和 `next_offset` 编码成 URL-safe base64 JSON 游标；解码时校验长度、字符集、版本、offset 范围和查询词一致性。游标是无状态且不加密的，不包含账号或身份信息，但调用方必须原样回传；同时传非零 `offset`、换词或换来源都会被拒绝。

拒绝服务端会话游标：它需要额外的跨请求状态和过期清理，而当前单进程客户端只需把上游返回的三个字段绑定到一次查询生命周期。也拒绝继续接受官网 offset 作为 App 游标，因为两者语义不同，混用会静默跳页。

## Normalization

只接受唯一的 `tab_type=11` 页。`data` 必须是数组，单元格的 `video_data` 支持数组和对象两种形态；标题优先 `title`，缺失时回退到高亮标题。只保留 `content_type=1004` 的普通短剧，过滤 `1003` 创作者合集和其他内容族；19 位 ID 保持字符串，跨单元格去重，`episode_count` 作为 `episode_cnt` 的回退。`has_more` 必须为布尔值，续页 `next_offset` 必须严格推进；终页不生成游标。

## API and UI

HTTP 与 native 搜索增加 `cursor` 查询参数，`source` 缺省为 App；`offset` 仅保留给显式 `source=web` 诊断。OpenAPI 与 TypeScript 契约由 Rust 生成，`SearchResult.cursor` 可选，仅在 App 还有下一页时出现。

共享 UI 首屏固定请求 `source=app`；加载更多只接受 `source=app`、完整游标和可推进的 `next_offset`。失败重试复用同一游标，成功后按 `series_id` 去重；换词、刷新、导航和卸载都会使旧续页结果失效，即使传输层忽略取消也不能写回。`source=web` 不出现在产品路径。

## Verification

- 离线：catalog fixtures、core loopback、HTTP、native 与共享 UI 行为测试覆盖数组/对象形态、过滤、游标推进、失败重试、去重、取消竞态和非推进游标。
- 真实：2026-12-15 对 `钢铁` 的匿名探针得到首屏 3 条、`next_offset=6`；第二页 12 条且 12 条新增、`next_offset=26`；首项详情 590 集。
- 未验边界：未证明所有关键词、地区、账号态或长期上游稳定性；未验证媒体段可播放；未做物理 TV、IME 或 assistive-technology 验收。真实探针只代表当次匿名目录读取。
