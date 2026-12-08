# 设置页整页滚动（2026-12-08）

桌面设置页原来把返回、标题和读取错误固定在顶部，只让 `settings-content` 的内层 `Scroll` 滚动设置分区。现在桌面分支改由 `PageScroll` 承载：返回、标题、错误提示和全部设置分区在同一条页面滚动里；`settings-page` 是外层容器，`settings-content` 是这条页面 `Scroll`。TV 仍保持安全区内的固定标题、分类栏和内容 `Scroll`，遥控路径不变。

改动文件：`packages/app/src/pages/SettingsPage.tsx`、`packages/app/test/settings.tsx`。`DESIGN.md` 的「桌面设置保持单页滚动」原契约已覆盖，无需改字。

## 验证

- `pnpm check`、`pnpm build`、`pnpm fmt:check`、`pnpm lint`：通过。
- `pnpm ui:test --filter settings`（Web 宿主，fixture 数据）：desktop 9 passed／0 failed／1 skipped；TV 7 passed／0 failed／1 skipped；failures 为空。
- 新增断言：桌面 `settings-back` 的 `y` 位于 `settings-content` 页面滚动的可视区内，证明标题/返回随整页滚动而不是固定在外层。

## 限制

- 只覆盖 Web fixture；未在真实 macOS 窗口和 Android TV AVD 观察滚动条、滚动位置、键盘翻页和视觉。桌面整页滚动的真实手感仍需正式入口复核。
- 设置页的滚动改版只重跑了 settings 套件；其他页面的 `PageScroll` 未改动。
- `apps/desktop/.nsh` 中的本地滚动截图与旧的 `settings-content` 内层滚动对应，未作为本轮证据。
