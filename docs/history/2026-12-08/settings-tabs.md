# 桌面设置改为顶部分类标签（2026-12-08）

桌面设置从「单页平铺全部分区」改为顶部 Tabs 分类：外观、播放、账号、应用更新、本机数据、诊断数据、关于按实际可用性出现，一次显示一个分类。页面保持「设置」标题，标签只做导航；标签行 24 间距、40 高，吸顶并在底部收一条分隔线；单类内容随整页滚动、全宽，不再重复 20 分区标题。账号改为头像、名称和说明组成的身份行；TV 的固定分类栏与内容面板不变。

官方 `Tabs`（`line`）承担分类、键盘方向键和读屏；页面继续使用 `PageScroll`，单类内容随整页滚动。改动文件：`SettingsPage.tsx`、`settings/account.tsx`、`settings-section.tsx`、`settings.tsx` 测试、`DESIGN.md`。

## 验证

- `pnpm check`、`pnpm build`：通过。
- `pnpm ui:test --filter settings`（Web 宿主，fixture 数据）：desktop 9 passed／0 failed／1 skipped；TV 7 passed／0 failed／1 skipped；failures 为空。
- 桌面 `selectPanel` 改为按 `settings-tab-*` 切分类；关于页测试先选「关于」标签；设置页返回/标题左缘、页头在整页滚动区内的断言继续通过。
- `pnpm fmt:check`、`pnpm lint`：通过。

## 限制

- 只覆盖 Web fixture；未在真实 macOS 窗口和 Android TV AVD 观察标签吸顶、键盘方向键、焦点环、深浅色和窄窗换行。账号未登录/读取中/已登录三种身份行需要真实宿主复核。
- 只重跑了 settings 套件；其他页面未改。
- `settings-page-scroll` 批次的整页滚动仍是本页基础；本批次只替换桌面分类呈现。
