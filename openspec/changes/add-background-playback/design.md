# Design

## Context

动机与范围见 `proposal.md`。本变更建立在 `restore-focus-visibility-semantics` 之后：`inactive` 已经不再暂停，播放器只在真实 `background` 或离页时按默认策略暂停、保存并释放 `Media` lease。当前设置持久化在 `packages/app/src/settings.ts` 的设备存储中，桌面与 TV 各有播放设置组件；`quietWatching` 已有“只在桌面显示”的先例。

现有 NSH `<Video>` 的 `audioSession` 文档主要描述 iOS/Android 的音频会话；桌面宿主在窗口隐藏/最小化时是否自动挂起视频元素必须通过真实宿主验证，不能仅凭 TSX 层不写 `paused` 就宣称后台播放可用。TV 不提供该功能，也不应显示一个无效开关。

## Goals / Non-Goals

**Goals:**

- 在桌面播放设置增加默认关闭、可持久化、可随恢复默认设置重置的后台播放开关。
- 只在用户显式开启且当前确有播放意图时，真实 `background` 保留媒体、音频、位置和进度。
- 返回前台不重取同一表示，暂停/结束/失败时保持诚实状态。
- 自动续集遵循现有设置，但自动跨季永远只能在前台发生。
- 真实桌面宿主上验证继续播放能力；TV 保持原有后台暂停。

**Non-Goals:**

- 不提供 TV/移动端后台播放，不装配 TV 后台设置、能力适配或后台播放 Preview 入口；不新增画中画、系统媒体通知、锁屏控制或后台下载。TV 保留离开应用暂停、保存进度、返回续播、诊断浮层与可见性/焦点行为。
- 不改变 `autoplayNextSeason` 的前台限定，不改变视频清晰度、码率和播放源协议。
- 不把 `inactive` 纳入这个开关；失焦继续播放由前一变更统一保证。
- 不对隐藏窗口承诺继续渲染视频帧；要求的是音频、媒体时间与进度继续，返回时画面与状态一致。

## Decisions

### 1. 后台播放是设备级布尔偏好，只在桌面露出

在 `Preferences` 增加 `backgroundPlayback: boolean`，默认 `false`：

- `readPreferences` 用原有逐字段校验读取；旧数据缺失或类型错误时回落 `false`，保留其他偏好。
- 新增 `setBackgroundPlayback`，失败写入沿用 `failedKey`/行内重试；`reset()` 和 `isDefault()` 纳入该字段。
- 桌面 `desktop/settings/playback.tsx` 在其播放设置区增加一个带说明的开关行，使用现有 `SettingsToggleRow`/`SettingsRow` 与分隔线体系；TV 的 `tv/settings/playback.tsx` 不渲染它，运行时也忽略该偏好。
- 更新桌面/共享所需的中英文 locale 并执行 i18n 校验；不新增 Rust、HTTP、native 合同或数据库字段。

`packages/app/locales` 是统一翻译源，`apps/*/locales` 由 `cargo xtask i18n sync` 全量生成；TV 生成目录里的同名翻译不代表装配该功能，不手工删除生成键。共享偏好和目标防护仍供桌面及跨端兼容回归使用，不因移除 TV 专属 Preview 死入口而删除。

选择在应用设置页控制而不是播放器内临时控制：偏好需要在下次最小化前就已确定，且不应在播放中被误触。也避免给 TV 造一个没有真实后台语义的入口。

### 2. 保留媒体的判定是“真实后台 + 用户开启 + 有播放意图”

播放器增加明确的保留判定，而不是把 lifecycle 条件从 `active` 改成 `background`：

```text
playbackIntentActive =
  pageActive && !paused && !completed && !error

retainInBackground =
  desktopTarget
  && backgroundPlayback
  && playbackIntentActive
  && reallyBackground(windowState, lifecycle)
```

`reallyBackground` 使用前一变更提供的真实可见性/全屏过渡判断。`preparing` 和 `buffering` 也属于播放意图：用户已经按下播放并离开，继续准备/缓冲是合理的；暂停、已经结束、报错或从未开始会话不因隐藏而启动播放。

进入 `background` 时：

- `retainInBackground` 为真：保留当前 `Representation`、`Video`、lease 和进度会话，**不**执行暂停、`media.set(undefined)`、`lease.stop()`、`hadBackground = true`、统计重置或诊断丢弃；可先保存一次当前 checkpoint，之后继续按真实进度定期保存。
- 为假：保持旧路径，暂停、checkpoint、flush、释放 lease、清空媒体并设置 `hadBackground`；返回后重新准备暂停态，且不自动播放。

`inactive` 永远不由这个开关决定：无论开关开或关，前一变更都让可见失焦窗口继续播放。

### 3. 返回前台复用同一媒体 owner，不制造自动续播

保留播放时把 `hadBackground` 保持为 false，返回 `active` 不调用 `refresh()`，不产生新的 `/play/info` 或表示切换。控件显示 `Video` 的真实 `paused`、位置、完成或失败状态。

- 若宿主机在后台把媒体暂停但没有报错，返回时 `paused` 必须反映实际状态，不能只根据 `lifecycle` 推断“正在播放”。
- 若媒体在后台报错，进入现有可恢复失败路径；返回显示重试，不伪造继续进度。
- 若宿主冻结回调，统计和进度只接受真实 `onProgress` 样本；恢复后按现有 5 秒间隔/时钟规则切断跳跃，不补算后台时间。
- `running()`、`playingIdentity`、`onProgress`、统计收集和播放诊断不再要求 `lifecycle === 'active'`，而使用“页面 active 且允许播放”（可见，或桌面真实后台且已开启并保留）。这样进度保存、观看统计和诊断不会被窗口切换误清零。

### 4. 剧集边界在后台保持可控

后台播放时 `onEnd` 仍需被处理，否则短剧在一集结束后会一直卡在结束状态：

- 同一季存在下一个未锁定集且 `autoplayNext` 开启：允许内部自动切到下一集并在后台继续；这是一条不依赖键盘焦点的内部续集路径。
- `autoplayNext` 关闭、没有下一集或下一集不可用：停在完成状态，不继续准备其他集。
- 最后一集即使 `autoplayNextSeason` 开启，也不在后台跨季；`nextSeason()` 继续要求 `windowFocused`/`active`，返回前台后才可按原流程继续。
- 手动切集、选择其他季、播放/暂停/seek 仍要求活跃窗口的输入，不因内部自动续集放宽用户输入条件。

### 5. 桌面宿主按真实能力实现，TV 不伪装支持

先在 macOS 真实桌面入口验证：关闭窗口/最小化后，`Video` 保持挂载时音频和媒体位置是否真实继续；同时检查 Windows/Linux 可用宿主探针。若 NSH 的桌面视频元素在隐藏时自动暂停或冻结，必须在桌面宿主适配边界提供最小能力的后台音频/时间延续，或者按能力探测把该开关视为不可用，不能只在 TSX 里保留状态却让声音停止。

`audioSession` 不是桌面后台播放的充分证据；需要按宿主实际行为验证。TV 运行时固定禁止后台继续，不渲染开关；移动端不在本项目范围。

## Risks / Trade-offs

- **后台继续消耗网络、解码或流量** → 默认关闭，只在用户明确开启后生效；只允许同一季 `autoplayNext`，自动跨季仍需前台，暂停/结束/失败不启动新播放。
- **隐藏宿主没有音频输出但 TSX 看似在播放** → 用真实桌面宿主探针验收，不能只以 headless 生命周期测试通过为准；未实现能力的宿主不得显示为可用。
- **系统休眠或宿主挂起导致进度跳跃** → 统计沿用真实样本与 5 秒 gap 规则，进度以 `Video` 实际位置为准；返回不编造已经播放的秒数。
- **后台自动下一集产生意外请求** → 由 `backgroundPlayback` 与 `autoplayNext` 双重约束，且仅限同季已解锁集；默认关闭。
- **降级到不识别该字段的旧版本** → 旧读取器会丢弃未知字段，回退为默认关闭；这是可接受的功能降级，不影响历史或账号数据。

## Migration Plan

新增字段缺失即 `false`，无需数据迁移。实现顺序依赖 `restore-focus-visibility-semantics`：

1. 加入偏好字段、读取/重置/错误处理和桌面设置行。
2. 改播放器保留判定、返回路径、统计/进度/诊断条件。
3. 处理后台剧集结束与同季自动续集，并加 `backgroundPlayback` 与 `autoplayNext` 的组合测试。
4. 在 macOS 真实宿主与可用桌面宿主确认隐藏/最小化后的音频和位置；TV 复验无设置且后台暂停。
5. 更新 `docs/FEATURES.md`、`docs/feature-ledger.md` 和 OpenSpec 归档说明。

回滚只需移除偏好和播放器保留分支，恢复默认“真实后台暂停”；不涉及服务端或持久数据迁移。
