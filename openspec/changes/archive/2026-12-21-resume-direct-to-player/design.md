# Design

## Context

`store.watch` 过去只做 `nav.push({ name: 'detail', drama, autoplay: true })`，由详情页在 `episodes` 到达后通过 effect 调 `play(startEpisode())`。这条链路有三个问题：

1. 用户点“继续第 2 集”先看到详情页，再被替换为播放器，返回栈里也留下详情层。
2. 自动播放依赖 effect 观测数据到达后写路由信号，属于 NSH debug 告警“在 effect／组件体中写 signal”的模式，也把导航意图藏在页面副作用里。
3. 保存集不可用时，旧行为停在详情并显示提示，但没有独立于详情页的续播目标解析，后续清理 effect 时容易丢行为。

## Goals / Non-Goals

**Goals:**

- 可用的保存集与无记录的播放动作都直达播放器，不经过详情路由。
- 保存集不可用或详情读取失败时回退详情，显示既有恢复提示，绝不把旧进度套到其他集。
- 续播解析可取消、可被更新的导航意图作废，不产生迟到跳转。
- 详情页只保留派生分段与显式播放，不再有耦合数据的导航 effect。
- 仓库内 TSX 不再触发 NSH `a signal was written in ...` debug 告警。

**Non-Goals:**

- 不改 Rust 核心、播放进度保存策略或播放器内的续播恢复。
- 不修改 `nsh-longbridge` 审核提交，不在本仓库补丁官方 crate；官方 Rust 组件（toast／alert／dialog／item／alert_dialog 与 `nsh-base` toast）内部的同类 debug 告警留给上游修复。
- 不改历史页行点击进入详情的既有交互。

## Decisions

### 导航前解析续播目标

新增 `resolveResumeTarget(request, drama, resume, signal)`，放在 `packages/app/src/resume-target.ts`：

- `seriesDetailUrl(drama)` 与详情页共用同一 URL 规则；`content_type === '1003'` 或无效 `series_id` 直接回退详情（这类对象本来就不能从详情页播放）。
- 读取结果经 `normalizeDetail` 校验，再用 `mergeSeriesDetail` 合并，和详情页的归一化保持一致，避免两套解析漂移。
- 有 `resume.video_id` 时用 `episodeMatches` 在同一 Provider 命名空间内匹配未锁定集；匹配到返回 `{ kind: 'player', drama: detail, episode }`，否则返回 `{ kind: 'detail' }`。
- 没有 `resume.video_id` 时取首个未锁定集直达播放器；没有可播集则回退详情。
- 请求失败（非主动取消）返回详情；主动取消继续抛出，由调用方静默收敛。

备选“保留详情路由 + autoplay 标记”：实现更少，但页面闪动、多一层返回栈，并继续把导航写在 effect 中，不符合最佳实践，已否决。

### `store.watch` 异步解析与竞态收敛

`watch` 在解析前记录 `watchRevision`、当前路由深度与栈顶路由对象：

- 任何新的导航入口（`navigate`、`back`、`play`、`open`、`openActor`）都调用 `cancelWatch()`：递增 revision 并 abort 正在进行的请求。`cleanup` 时同样取消。
- 解析返回后用 revision、abort 状态、栈深度与栈顶路由身份四重校验；任一变化即丢弃结果，不导航。
- 解析成功且目标为播放器时直接 `nav.push({ name: 'player', ... })`；回退时 `nav.push({ name: 'detail', drama })`。

这样不需要把异步结果写进页面状态，也不依赖路由变化来取消旧请求。

### 移除详情 `autoplay` 与 effect 分段同步

- 删除 `Route` 的 `autoplay` 字段、`DetailPageProps.autoplay`、`createDetailPageState` 的自动播放 effect，以及桌面／TV `Pages` 的传参。
- `segment` 从“effect 写 `signal(0)`”改为派生：用户选择记录为 `{ key, value }`，`key` 取自剧集身份、所选季与 `content_type`；键不匹配时回退到 `savedSegment()`（保存集所在页，无保存集为 0）。手动选择在后续元数据更新与同季刷新中保留，换季自动失效。
- 删除“定位当前集”按钮、`locateSegment` 与三端 `episode.locateCurrent` 文案：默认已落在保存集所在分段，按钮是重复动作。

### effect／组件体写 signal 的清理原则

- effect 中调用会写 signal 的异步控制器、加载函数或状态更新时，把写入包在 `untracked(...)` 中，只保留真正驱动重算的依赖读取。
- 能由数据推导的值改为派生函数（详情分段），不在 effect 里同步信号。
- 事件里需要延后到渲染管线之外的布局度量（`SettingsRow` 宽度）用 `queueMicrotask` 写入。
- 组件注册表（`CardControls`）在 effect 中增删成员时只写注册表状态，不在组件体中直接写 signal。

## Risks / Trade-offs

- **[直达前多一次详情请求]** → 播放前需等待一次详情 RTT；换来无页面闪动和正确回退。请求带 abort，用户离开即取消。
- **[详情页与解析各读一次详情]** → 直达成功时不再读详情；只有回退详情时才由详情页重新读取，可接受。
- **[并发点击]** → 每次 `watch` 递增 revision 并 abort 上一次请求，只有最新一次能导航。
- **[保存集锁定]** → 视为不可用并回退详情显示恢复提示，不尝试绕过锁定。
- **[官方组件告警仍会出现在测试日志]** → 已在完整桌面套件中按 Rust 栈确认来源与数量；本仓库不修改 registry 源码或 pinned rev，后续随上游修复版本升级解决。

## Migration Plan

单次工作区变更：先加解析器与 `store.watch`，再去掉 `autoplay` 路由／effect 与定位按钮，最后清理 effect 写点并跑三端检查与共享回归。回滚时可一起恢复 `watch` 到详情路由与 `autoplay` effect；无持久化格式或数据库变更。

## Open Questions

- 上游 `nsh-longbridge` 与 `nsh-base` 何时发布包含 signal 写入清理的版本；当前最新 `nsh-longbridge` 仅部分修复 dialog／toast，其余组件与 `nsh-base` toast 仍未修。
