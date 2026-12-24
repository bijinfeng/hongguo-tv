# Tasks

## 1. Host Playback Facts and Contracts

- [x] 1.1 在 `crates/core` 为 `PlayInfo` 增加可选的完整表示字节长度字段，并在 `crates/playback-host` 仅对宿主已知总长的单个完整表示从准备结果填充，分段或未知总长省略；补测试覆盖完整单文件有值、HLS/未知缺失且响应不含上游 URL 或路径，验证 `cargo test -p hongguo-core -p hongguo-playback-host` 通过。
- [x] 1.2 在 `crates/http-api` 更新 OpenAPI schema 与响应说明，在 `crates/native-bridge` 保持同一序列化语义，运行 `cargo xtask codegen` 重新生成 `packages/contracts`；补 HTTP 与 native 测试覆盖携带/省略长度两种响应一致，验证 `cargo xtask codegen --check`、`cargo test -p hongguo-http-api -p hongguo-native-bridge` 通过。
- [x] 1.3 在 `packages/core-client` 校验可选字节长度为非负整数并对畸形值按缺失/契约错误处理，随 `play()` 结果向 app 暴露；补客户端测试覆盖旧宿主缺字段、0、负数、小数与超大值，验证 `cargo xtask check --target desktop` 通过。

## 2. Host Player Telemetry Boundary

- [ ] 2.1 在宿主视频适配边界实现可选的首帧已呈现信号与累计帧计数：首帧只在平台播放器真正呈现首帧时触发一次并绑定当前表示，帧计数只在平台明确报告时给出 `{ dropped_frames, total_frames? }`，缺能力的平台返回不可用而不是 0；补宿主层测试覆盖首次帧只触发一次、旧表示/重复事件被忽略、缺能力不报错，验证 `cargo xtask check --target all` 与对应宿主套件（`cargo xtask tv` / `cargo xtask host`）通过。
- [x] 2.2 把该遥测以可选、带能力探测的接口接到 app 的播放器消费层（`packages/app/src/pages/player/media.tsx` 或其独立适配模块），不改变现有 `onLoad`/`onProgress`/`onBuffer`/`onError` 语义；用模拟宿主验证有信号时上报观测、无信号时字段保持缺失，验证 `cargo xtask ui test --target all --filter player` 通过。
- [ ] 2.3 若当前 NSH 0.10.1 无法提供所需信号，按工程规则把 `.nsh-version`、Cargo 依赖与锁文件一起升级到含该能力的发布版本（不新增 Git patch 或混用版本），并记录各平台真实可得字段；验证 `cargo xtask deps check` 通过且无能力平台仍保持字段缺失。

## 3. App Diagnostics Session Model

- [x] 3.1 新建 app 层播放诊断会话模块，拥有 active session、单调时钟起点、媒资准备/宿主加载/首帧/丢帧更新、结束与失败状态，并只接受当前 revision 的事件；补假时钟与事件序列测试覆盖完整成功、只有 `onLoad` 无首帧、首帧前暂停得到 `—`、切换后迟到事件被丢弃、异常早到信号被忽略、失败阶段与自动重试恢复，验证 `cargo xtask ui test --target all --filter diagnostics` 通过。
- [x] 3.2 实现平均码率与诊断格式化：仅在完整字节长度和时长都为正且属于同一表示时计算 `bytes × 8 ÷ duration` 并标为平均编码码率，缺失字段统一显示 `—` 且不带单位，宿主明确报告的 0 丢帧显示 0；补测试覆盖 0、缺失、未知时长、分段无字节长度与大数单位换算，验证 `cargo xtask ui test --target all --filter diagnostics` 通过。
- [x] 3.3 实现本机持久化：用独立于 `Preferences` 的版本化设备存储保存最近 5 条已结束摘要，白名单裁剪字段、错误消息经 `sanitizeDiagnosticText` 截断，损坏/版本不符/写失败降级且不中断播放；补测试覆盖重启后读取、淘汰最旧、损坏与版本不符回空态、写失败保留内存摘要、恢复默认设置不影响记录、敏感 URL/路径/令牌不入库且从不调用上报通道，验证 `cargo xtask ui test --target all --filter diagnostics` 通过。

## 4. Settings, Player and TV Surfaces

- [x] 4.1 在共享诊断设置组件中增加“播放诊断”小节（会话切换、状态、三项耗时、媒体属性、平均码率、丢帧、最近错误、空态与仅本机说明），并调整诊断数据面板可见条件为可上报或本机诊断可用，发送诊断数据行仍只在上报宿主可用时出现；更新设置测试覆盖有记录/空态/多会话切换/缺失 `—`/无法上报宿主/上报开关变化不影响本机摘要，验证 `cargo xtask ui test --target all --filter settings` 通过。
- [x] 4.2 在播放器 `player-more` 播放设置面板增加只读“播放诊断”入口与实时摘要面板：随事件更新、忽略旧表示事件、不改变播放与控件状态，关闭按钮/Back/Escape 先关诊断并把焦点交回入口且原有返回与快捷键恢复，失败时显示阶段与错误码且原有重试仍可用；更新播放器测试并验证 `cargo xtask ui test --target all --filter player` 通过。
- [x] 4.3 在 `packages/app/locales/settings.yml` 与 `packages/app/locales/player.yml` 增加中英文诊断、状态、耗时、缺失值与错误阶段文案并运行 `cargo xtask i18n sync`；补 TV 放大字号与遥控焦点顺序覆盖，验证 `cargo xtask i18n check` 通过、`cargo xtask ui test --target all --filter settings` 与桌面/TV visual sweep 无重叠或截断。
- [x] 4.4 更新 `docs/FEATURES.md` 与 `docs/feature-ledger.md`，记录本机播放诊断字段、逐宿主真实可得能力、缺失值语义与不上传边界；用 `rg` 核对文档与实现一致且没有把 `onLoad` 描述成首帧。

## 5. Integration and Real Host Acceptance

- [x] 5.1 运行跨层验证：`cargo fmt --check`、`cargo xtask codegen --check`、`cargo test -p hongguo-core -p hongguo-playback-host -p hongguo-http-api -p hongguo-native-bridge`、`cargo xtask check --target all`、`cargo xtask ui test --target all`、`cargo xtask i18n check`、`cargo xtask deps check` 与 `openspec validate playback-diagnostics --strict`，确认全部通过。
- [ ] 5.2 用正式桌面与 TV 入口和真实可播放来源验收：播放一集后设置页出现真实摘要，媒资准备与宿主加载对应实际时点，首帧/平均码率/丢帧与各平台宿主真实能力一致（不可得显示 `—`），播放器内实时摘要与设置摘要一致，无记录时为空态；记录来源、宿主、数据、逐平台可得字段与未验边界到 `docs/feature-ledger.md`，不以夹具结果替代。
- [x] 5.3 复核最终实现与 spec 场景逐项对应：存储与界面不含媒体地址、本地路径、令牌、账号标识或内容标题；上报关闭时无网络，上报开启时播放诊断也不会被自动发送；确认无新开关或播放行为变化后，仅在主线程获授权时才进入归档/合并流程。

## Workflow follow-up

- 用户确认并完成验收后，再执行 OpenSpec archive、提交或合并；本规划阶段不触碰这些步骤。
