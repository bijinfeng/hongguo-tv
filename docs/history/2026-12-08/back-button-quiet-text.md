# 返回动作文字化（2026-12-08）

共享 `BackButton` 的页头形态从「ghost 控件」改为「文字动作」：桌面静止 `muted-foreground`、悬停 `foreground`，悬停底片透明；电视保持 `foreground` 和焦点环，无底片；影院顶栏保留官方 ghost 底片。两端的图标从页面内容左缘起排，按钮内距不再制造 10 点偏移。仍然使用官方 `Button`，按下、焦点、禁用、命中区和读屏不变。

改动文件：`packages/ui/src/back-button.tsx`、`packages/app/src/pages/{SettingsPage,Account,Search,Actor,Detail}.tsx`、`DESIGN.md`。设置页标题增加 `settings-title` 测试 ID，设置套件增加返回左缘断言。

## 验证

- `pnpm check`：通过，desktop／tv／harness 均完成。
- `pnpm build`：通过，三端均完成。
- `pnpm ui:test --filter settings`（Web 宿主，fixture 数据）：desktop 9 passed／0 failed／1 skipped；TV 7 passed／0 failed／1 skipped，见 `artifacts/ui/web/desktop/manifest.json` 与 `artifacts/ui/web/tv/manifest.json`，failures 为空。
- 新断言：桌面 `settings-back.x === settings-title.x`，TV `settings-back.x === settings-navigation.x`，在真实应用布局中通过。
- `pnpm fmt:check`、`pnpm lint`：通过。

## 限制

- 只覆盖 Web fixture；未在真实 macOS 窗口或 Android TV AVD 观察静帧、悬停、焦点环、深浅色和系统字号。muted 静止色的可发现性、TV 焦点环与文字态的搭配仍需真机复核。
- 本轮只跑设置套件；账号、详情、演员、搜索的返回共用该组件，其套件未在本次改动后逐页重跑。
- 设计阶段的交互稿不属于产品证据；正式验收仍以真实入口和真机为准。
