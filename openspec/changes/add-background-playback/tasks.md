# Tasks

## 1. Dependency and Preference

- [x] 1.1 确认 `restore-focus-visibility-semantics` 的共享可见性谓词、inactive 播放器继续行为和真实后台暂停回归已落地；验证对应测试通过后再开始本变更，避免把失焦问题重新混入后台播放开关。
- [x] 1.2 在 `packages/app/src/settings.ts` 增加 `backgroundPlayback: boolean` 偏好（默认 `false`），支持旧数据缺字段/错误类型回落、setter、重置、`isDefault`、`failedKey` 和写入失败重试；补设置持久化测试并验证 `cargo xtask ui test --target all --filter settings` 通过。
- [x] 1.3 仅在桌面 `desktop/settings/playback.tsx` 增加带说明、错误和重试的后台播放开关行；不装配 TV 后台设置、能力或 Preview 入口，保留共享目标防护及 TV 无此项断言；补齐所需中英文 locale 并验证 `cargo xtask i18n check`、设置页桌面/TV 测试通过。

## 2. Background Playback Lifecycle

- [x] 2.1 在 `pages/Player.tsx` 实现保留判定：仅桌面目标、用户开启、页面 active、准备/缓冲/播放中且真实 `background` 时保留媒体、lease、位置和诊断会话；关闭开关、暂停、完成、失败或未开始时不启动/保留；inactive 仍由前一变更无条件继续；补播放器测试并验证 `cargo xtask ui test --target all --filter player` 通过。
- [ ] 2.2 实现返回与恢复：保留后台播放后回到 active 不重新准备、不产生新的 `/play/info`；宿主暂停、报错或冻结回调时显示真实状态并走既有恢复路径，不编造进度；补返回、失败、无回调测试。
- [x] 2.3 调整进度、观看统计和播放诊断条件：后台实际前进的媒体时间按真实样本计入/保存，暂停、缓冲、冻结和宿主挂起不补算；更新统计与诊断相关测试并验证 `cargo xtask ui test --target all --filter statistics`、`--filter diagnostics` 通过。
- [x] 2.4 处理后台剧集边界：`onEnd` 允许在后台完成，只有 `backgroundPlayback` 与 `autoplayNext` 同时开启且同季存在未锁定的下一集时才自动续集；自动下一季仍禁止在后台发生；手动切集/seek 仍要求 active 输入；补 seasons/player 组合测试并验证通过。

## 3. Host Capability and Documentation

- [ ] 3.1 用正式桌面入口验证 macOS 及可用 Windows/Linux 宿主在隐藏/最小化后的 `<Video>` 音频和媒体位置行为；如果 NSH 宿主会挂起媒体，则在桌面宿主适配边界提供最小延续能力或按真实能力隐藏开关，并记录证据，不把未实现的宿主显示为可用。
- [ ] 3.2 兼容性复验（不是 TV 后台功能交付）：TV 无后台设置或能力，离开应用暂停、保存进度、返回续播及诊断/焦点不退化；保留对应回归并按版本记录 Android TV AVD 结果。
- [x] 3.3 更新 `docs/FEATURES.md` 与 `docs/feature-ledger.md`，记录默认关闭、仅桌面、后台保留、同季自动续集/不跨季、统计口径和逐宿主能力边界。

## 4. Integration and Acceptance

- [x] 4.1 运行跨层检查：`cargo fmt --check`、`cargo xtask check`（默认全部目标）、`cargo xtask ui test --target all`、`cargo xtask i18n check` 与 `openspec validate add-background-playback --strict`，确认全部通过。
- [ ] 4.2 用正式桌面入口和真实可播放来源验收：开启开关后最小化/隐藏，音频与进度真实继续，lease 未释放，返回不重取；关闭开关恢复默认后台暂停；暂停/完成/失败不自动续播；记录宿主、数据、观察结果与未验边界。
- [x] 4.3 逐条核对 spec 场景与实现，确认 TV 和设备不支持的宿主不会伪装后台播放，后台自动跨季不会发生，且 `restore-focus-visibility-semantics` 的失焦行为保持不变。

工程检查和完整两端 UI 回归已通过，覆盖上述 settings／player／statistics／diagnostics／seasons 的合成回归。2.2 的返回不重取、后台失败和冻结样本路径已覆盖，但 NSH 0.10.1 未暴露真实 paused 状态观测，不能完成宿主主动暂停的对账，因此本项保持未勾选，能力闸门固定关闭；保留内置 Video 的正式适配边界与解禁条件见 `docs/FEATURES.md`、`docs/feature-ledger.md`。2026-12-24 Android TV 固定工具链已补齐，API34 arm64 AVD 正式 Native 真实播放／后台停钟／历史及重启续播通过，原历史断言的来源前缀兼容已修正；macOS 会话仍锁屏，Windows／Linux 本轮不可用，3.1／3.2／4.2 的勾选仍保留给独立真实验收。未完成真实验收前不归档，不把合成注入能力宣称为生产宿主支持。

## Workflow follow-up

- 完成评审与真实验收后，按项目流程归档该变更；不要在前一变更归档前单独发布不完整的后台播放行为。
