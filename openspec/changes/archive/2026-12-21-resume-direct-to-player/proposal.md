# Proposal

## Why

首页“继续第 N 集”与精选的播放动作当前先进入详情路由，再由详情页的 `autoplay` effect 等选集加载后写入导航状态跳到播放器。用户会看到详情页短暂出现、返回栈多出一层详情；同时“在 effect／组件体中写 signal 触发下一轮导航”正是 NSH 0.10.1 debug 构建 `a signal was written in ...` 告警指向的模式。播放目标应当在导航前解析完成，再一次性进入播放器。

## What Changes

- 新增 `resolveResumeTarget`：播放／续看前按剧集身份读取并归一化详情；保存的 `video_id` 仍存在且未锁定时，直接打开该集播放器；没有观看记录的播放动作从首个未锁定集直达播放器。
- 保存集不存在或已锁定、详情读取失败、对象不是可解析的系列详情时，回退到详情页，保留“原观看集已不可用”的提示与重新选集的恢复路径；不得把旧进度带到其他集。
- `store.watch` 改为异步解析并在解析期间收敛：用户另开详情、播放、搜索、账号／设置或返回时，过期的续播解析不得再导航。
- 移除详情路由的 `autoplay` 字段与详情页自动播放 effect；详情页分段由 effect 同步信号改为按季身份键控的派生值，用户手动选集仍优先于保存集所在分段。
- 删除详情页“定位当前集”按钮、文案与 `locateSegment`：默认分段已跟随保存集，按钮只在已定位时重复动作。
- 清理仓库内 effect／组件体写 signal 的同类模式（`untracked`、派生值或事件后置），消除本仓库 TSX 触发的 `a signal was written in ...` debug 告警；官方 Rust 组件内部的同类告警不在本变更内改上游源码。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `continue-watching`: 续看从“经详情页自动播放”改为“解析后直接打开保存集的播放器”，并明确不可用保存集的详情回退与不得迁移进度。

## Impact

影响 `packages/app/src/store.ts`、新增 `packages/app/src/resume-target.ts`、`packages/app/src/season-detail.ts`、`packages/app/src/content-identity.ts`、`packages/app/src/pages/detail/state.ts`、桌面／TV 详情与页面路由、三端 `player.yml` 文案，以及若干 effect 写 signal 的状态模块和回归测试。不修改 Rust 核心、生成契约或持久化格式；详情页显式“播放”按钮语义保持不变。归档、推送与发行不属于本变更授权。
