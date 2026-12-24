# Tasks

## 1. Media Store Snapshot and Safe Idle Cleanup

- [x] 1.1 在 `crates/media` 为 store 增加只读快照和安全清理结果：读取真实预算字节与当前符合空闲规则的条目数，清理复用 janitor 的同一资格判断并保持幂等；验证 `cargo test -p hongguo-media` 通过。
- [x] 1.2 扩充 `crates/media/src/store/tests.rs`，覆盖空缓存、增量/整文件/HLS 预算、释放和末位读者结束后的回落、刚发布但当前无读者的句柄不被清除、活跃读者保活到结束、超过空闲间隔条目被清除且可重入、并发准备不受影响以及无关目录不被触碰；验证上述测试全部通过。
- [x] 1.3 更新 `crates/media/README.md`，说明占用是当前进程内预算而非持久磁盘上限，手动清理只提前回收已闲置条目；按文档命令 `cargo test -p hongguo-media` 复跑。

## 2. Playback Host and Transport Parity

- [x] 2.1 让 `PlaybackService` 转发缓存快照与安全清理，不在服务层缓存副本；在 `crates/playback-host` 补服务级转发与重复清理测试，验证 `cargo test -p hongguo-playback-host` 通过。
- [x] 2.2 在 `crates/http-api` 增加 `GET /api/v1/play/cache` 与带空对象 body 的 `POST /api/v1/play/cache/clear`，返回同源严格 DTO、`no-store`、未配置播放服务时显式不可用，并更新 OpenAPI 路径与 schema；用 HTTP 路由测试覆盖成功、错误方法/参数、不可用和响应不含路径/URL/密钥，验证 `cargo test -p hongguo-http-api` 通过。
- [x] 2.3 在 `crates/native-bridge` 接入同样的两个请求分支与严格校验，保持响应字段、状态码和清理结果与 HTTP 一致；用 native parser/execute parity 测试覆盖 GET、POST、错误方法、意外字段和不可用，验证 `cargo test -p hongguo-native-bridge` 通过。

## 3. Core Client and Local-Data Settings

- [x] 3.1 在 `packages/core-client` 增加带类型的读取与清理函数，清理通过空对象 POST 发送，并对非负数/整数响应形状做校验；用后续设置 fixture 中的畸形、失败和成功响应验证客户端拒绝伪造数据，运行 `cargo xtask check --target desktop` 通过。
- [x] 3.2 增加 app 层播放缓存状态模块，拥有加载、刷新、清理 pending、错误恢复、请求版本和卸载后丢弃迟到结果；用可延迟/可失败的假 transport 验证旧读取不覆盖清理结果、重复提交被阻止、失败保留上次真实值，运行 `cargo xtask ui test --target all --filter settings` 通过。
- [x] 3.3 在 `SettingsLocalData` 的恢复默认设置上方加入真实占用行、可读字节单位、分隔线和仅在存在可清理条目时可用的操作，不加入容量滑杆/离线入口/无必要确认框；更新 `packages/app/test/settings.tsx` 与 `packages/app/test/visual-sweep.tsx`，覆盖桌面、TV、加载/空态/禁用/成功/失败重试及放大字号，验证 `cargo xtask ui test --target all --filter settings` 和桌面/TV visual sweep 通过。
- [x] 3.4 在 `packages/app/locales/settings.yml` 增加中英文占用、说明、清理、处理中和错误恢复文案，经 `cargo xtask i18n sync` 同步生成物；验证 `cargo xtask i18n check` 通过且页面无未翻译硬编码。
- [x] 3.5 更新 `docs/FEATURES.md` 与 `docs/feature-ledger.md`，记录占用只来自真实缓存、手动清理不改持久数据且没有持久容量设置，并移除 `local-data.tsx` 中已过期的“无法确认缓存容量”注释；对照 `rg` 检查旧注释已移除并用设置测试证明新文案对应真实行为。

## 4. Integration and Real Host Acceptance

- [x] 4.1 运行跨层验证：`cargo fmt --check`、`cargo test -p hongguo-media -p hongguo-playback-host -p hongguo-http-api -p hongguo-native-bridge`、`cargo xtask check --target all`、`cargo xtask ui test --target all --filter settings`、`cargo xtask i18n check` 和 `openspec validate playback-cache-maintenance --strict`，确认全部通过。
- [ ] 4.2 用正式桌面/TV 入口和实际可播放来源验证：准备真实媒体后本机数据出现真实占用；持有有效播放 handle 清理后继续 Range/seek 仍成功；空闲且无读者条目可被清理；历史、账号和设置不变。记录来源、宿主、数据及未验平台/交互边界到 `docs/feature-ledger.md`，不以夹具结果替代此项。
- [x] 4.3 复核实现未引入持久媒体文件、缓存上限设置、预取、删除无关目录或密钥/URL 泄漏；检查最终 diff 与 OpenSpec 场景逐项对应后，仅在主线程获授权时再进入归档/合并流程。

## Workflow follow-up

- 用户确认后再执行 OpenSpec archive、提交或合并；本规划阶段不触碰这些步骤。
