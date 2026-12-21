# Tasks

## 1. 续播目标解析

- [x] 1.1 新增 `packages/app/src/resume-target.ts`，复用详情 URL、归一化与合并规则，按 Provider 命名空间匹配保存集；无记录动作取首个未锁定集，缺失／锁定／读取失败回退详情。
- [x] 1.2 `store.watch` 改为导航前异步解析，记录 revision 与路由身份并在 `navigate`／`back`／`play`／`open`／`openActor`／`cleanup` 取消过期解析；成功时直接进入播放器，回退时进入详情。
- [x] 1.3 移除 `Route.autoplay`、`DetailPageProps.autoplay`、详情自动播放 effect 与两目标 `Pages` 传参。

## 2. 详情页与告警清理

- [x] 2.1 详情分段改为按季身份键控的派生值，保留手动选集优先与换季失效；移除“定位当前集”按钮、`locateSegment` 与三端 `episode.locateCurrent` 文案。
- [x] 2.2 清理仓库内 effect／组件体写 signal 的同类模式：状态控制器加 `untracked`、派生分段、`SettingsRow` 布局度量后置、`CardControls` 注册只写注册表状态。

## 3. 回归与验收

- [x] 3.1 更新并补充共享浏览回归：首页继续观看直达第 2 集播放器、精选播放直达首个可播集、详情入口仍进详情、保存集不可用时回退详情并显示既有提示且不播放。
- [x] 3.2 跑 `cargo xtask lint`、`cargo xtask fmt --check`、`cargo xtask i18n check`、桌面／TV `check`（`CARGO_BUILD_JOBS=2` 串行）与共享 UI 回归；确认 `autoplay` 只剩播放设置 `autoplayNext`。
- [x] 3.3 核对完整桌面测试日志：本仓库 TSX 的 `a signal was written in ...` 告警为 0；官方 Rust 组件内部告警按来源记录，更新功能台账并注明未 commit／push／release 与真实宿主未复跑边界。
