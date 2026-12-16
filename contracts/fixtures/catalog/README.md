# 目录行为样本

来源：`aston314/hongguo-tv@de9712bf358dcbdf8a188e26cba711e3e5354e8a`；`app-directory.input.json` 另参考 `b8ff3da6947d5fbfce1e28af892c9a5faf3f3a4c`。

- `search_web.go::parseWebSearchPage`、`search_web_test.go::TestWebSearchNormalizationAndEmptyPage`：website 分页、精确数值 ID、去重和非剧集过滤。
- `app-search.input.json`／`app-search.expected.json`：匿名注册 App 短剧搜索（`tab_type=11`）的合成响应，覆盖 `video_data` 数组／对象两种形态、标题高亮回退、19 位 ID 保持字符串、跨行去重、`episode_count` 回退，以及 `1003` 创作者合集和其它内容族过滤。续页游标是受版本约束的不透明值，内含词、`search_id`、`passback` 与 `next_offset`；调用方必须原样回传，且不能与别的查询词或来源混用。产品默认和 UI 翻页走 App；`source=web` 仅保留作诊断，不作为运行时回退。真实上游在第 3 页起仍可能返回 `has_more=true` 但 `data=[]`；解析器把空页判为终页，UI 对去重后零新增也终止，避免“查看更多结果”无进展循环。
- `hongguo_client.go::SeriesDetail`、`hongguo_client_test.go::TestSeriesDetailCreatesLockedEpisodes`：router JSON、视频顺序与 accessible_episode_cnt。缺失/零/超出视频数量时，按参考将已列出的集全部视为可访问。
- `hongguo_client.go::SearchSuggestions`、`hongguo_client_test.go::TestSearchSuggestionsNormalizesDramaActorAndKeyword`：固定官网 suggestion 的剧名／演员／关键词及 display_words、剧名回退。`suggestions.input/expected.json` 增加合成重复、未知类型及非播放身份，验证精确数值ID与严格有界输出；不运行Go。

所有标题、简介、图片地址、视频 ID 与响应均为合成数据；保留大整数格式用来检验 JavaScript 精度边界，没有 Cookie、账号、媒体或真实用户信息。`detail.expected.json` 保留旧 Drama 子集；完整详情另用 `series-detail.input.html` 验证。评论／剧评不输出，创作者合集被明确拒绝/过滤。

`app-directory.input.json` 参考上游 `b8ff3da` 的 `parseAppSeriesDirectory` 和 `testdata/series-directory.json`，补齐官网 3 集预览／`v1_` 网页 ID 场景：只接受数字、唯一、`vid_index` 连续的完整 App 目录，`category_schema` 可回退为标签。样本与官网预览页、完整详情页一起用于 catalog loopback 回归；真实匿名目录使用 `multi_video_detail/v1`，其可用性由单独的 live 探针记录，不由 fixture 证明。

完整详情参考同一固定提交的 `SeriesDetail`、`normalizeSeriesActors`、`normalizeRelatedDramas` 与 `extractDeferredRecommendations`。独立 `SeriesDetail` 将 Drama 扁平输出并添加有序演员和相关摘要，通用 Drama／历史不增加扩展。演员姓名最多100字符，只有合法且一致的十进制别名生成 `actor_id`，否则保留只读姓名；头像沿用公开 HTTPS 图片白名单。演员／相关原始数组合计各最多2048行，超限整页失败而不截断；相关推荐过滤当前剧、重复身份与不支持类型，不带选集详情。精确 detail_page 之外的 loader 不充当本剧详情；推荐内联数据为空时才解析 script 的 inert mergeLoaderData 属性，处理 HTML 实体及嵌套 JSON，不执行脚本。响应12MiB、嵌套推荐 JSON 8MiB、script数量2048、单标签属性64、递归深度32均有边界。专项：`cargo test --locked -p hongguo-provider-hongguo series_detail`；合成样本不证明官网当前响应或界面验收通过。

显式匿名完整详情探针：`cargo run --locked -p hongguo-provider-hongguo --example series_detail_probe -- --anonymous-live <public-series-id>`。只输出身份已核对及演员／可导航演员／相关剧／选集数量，不输出姓名、图片地址或响应原文；零条扩展只表示本次没有支持的数据。旧 `catalog_probe` 保留 Drama 兼容方法，不能作为完整扩展的在线证据。

联想每次最多10条、扫描前128行、响应256KiB；当前词trim后最多100 Unicode字符，空词不联网。名称／剧名最多100字符；元信息最多3个24字符分类、80字符上游热度文字及正集数，不生成热度。演员ID独立且不代表演员作品页已经实现；keyword即使像系列ID也不能推断为剧集。无本地输入词缓存／持久化；HTTP/native生成契约不等于输入联想界面已验收。

执行：`cargo test --locked -p hongguo-provider-hongguo --test catalog_contracts`；联想专项为 `cargo nextest run --locked -p hongguo-provider-hongguo suggestion`。测试直接消费 input 与 expected，不运行 Go，不访问网络。网络边界另由 loopback server 测试覆盖；官网检查单独运行，不能用本样本证明实时接口可用。

匿名官网 smoke（显式联网，不使用账号）：

```sh
cargo run --locked -p hongguo-provider-hongguo --example catalog_probe -- 重生
cargo run --locked -p hongguo-provider-hongguo --example suggestions_probe -- --anonymous-live
```

`catalog_probe` 现在先调用固定端点的匿名注册 App 搜索；有更多结果时按返回的不透明游标再取一页，核对来源、推进和跨页重复，再读取第一项详情，只输出数量和剧集 ID。2026-12-15 对 `钢铁` 的实测为：首屏 3 条、`next_offset=6`；第二页 12 条且 12 条新增、`next_offset=26`；首项详情 590 集。同一构建的 Web 实机预览（真实 Rust core、真实上游）首屏 4 条，第二次“查看更多结果”新增 12 条；第三次请求到空页后动作消失并把焦点交回搜索输入框。该结果只证明当时的匿名 App 目录和该次界面流程可用，不证明账号、媒体播放或物理 TV 通过；挑战、超时、地区差异或协议变更会明确失败。App 端点固定为 `api5-normal-sinfonlinea.fqnovel.com`，官网诊断端点固定为 `https://hongguoduanju.com`；loopback 注入只供离线测试，产品参数不能选择上游。

第二个探针必须显式提供 `--anonymous-live`，读取固定当前词的官网联想，仅输出各类型／合法系列的数量，不记录词、建议原文或身份。返回演员或关键词为0也只是当次结果，不能替代离线混合类型或UI验收。

演员作品：`hongguo_client.go::ActorWorks` 与 `TestActorWorksParsesNestedVideoList`／`TestActorWorksRejectsMismatchedActor` 为固定协议参考。`actor-works.input.html`／`actor-works.expected.json` 使用合成演员、剧目与图片；布局内的误导列表不能替代 `character_(id)/page`。数字ID保持精确；actor_id／actor_id_str／person_id 中每个已给出的值均须与请求一致，空列表成功，缺失／非数组列表失败。响应12MiB、原始列表2048行，超限整页失败；去重与不支持内容过滤不宣称官网所有未来作品都已穷尽。名称100字符、描述1024字符、标签最多3×24字符，异常可选字段省略；不返回选集详情或账号字段。

专项离线验证：`cargo nextest run --locked -p hongguo-provider-hongguo actor`。HTTP/native入口为 `/api/v1/actors/works?actor_id=...`，只有 actor_id；未知／重复参数、非空GET body、native body与普通POST均拒绝。Axum自动HEAD与全局OPTIONS保留框架语义。生成契约不代表演员作品界面已接通。

显式匿名演员页探针：`cargo run --locked -p hongguo-provider-hongguo --example actor_works_probe -- --anonymous-live <public-actor-id>`。只输出作品／字段存在性等计数，不记录姓名、简介、URL、身份或作品原文；失败明确退出。此结果仅说明当时该公开演员页的匿名读取，不替代UI或其他演员页面验收。
