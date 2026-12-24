# Proposal

## Why

桌面端当前仍使用系统默认标题栏，窗口顶部出现两层 chrome：系统标题栏（约 28–32）叠加应用自己的 86 顶栏。用户看到窗口标题“红果”和应用的品牌／页面名重复，垂直空间被吃掉，且系统标题栏与深色页面不成一体。macOS、Windows、Linux 三个平台的系统标题栏外观互不相同，无法与页面背景连续。

当前 NSH（0.9.0）提供 `window.titleBar: { style: "hidden", height }` 与 `TitleBar` 组件：隐藏系统标题栏后，macOS 仍保留原生红绿灯并垂直居中在给定高度内，Windows 由 NSH 按 Win11 风格绘制 caption 按钮。Linux 由 GTK overlay 绘制 `WindowControls`，但其尺寸与间距由桌面主题决定、不读应用的任何设置，`titleBar.height` 只移动其位置（[longbridge/nsh#4927](https://github.com/longbridge/nsh/issues/4927)，官方结论为不提供度量 API）。因此 Linux 改用官方推荐的无边框 + 自绘方案，其余平台保留原生控件。

2026-12-17 更新：NSH 0.10.0 已发布 `titleBar.controls: "app"`，Linux 恢复 GTK frame，只保留应用按钮；无边框与自绘缩放柄已移除。

## What Changes

- **BREAKING**：桌面窗口从系统标题栏改为隐藏标题栏 + 应用自绘标题栏。窗口外观、可用垂直空间与拖拽区域随之改变。
- `apps/desktop/nsh.json` 增加 `window.titleBar: { style: "hidden", height: 48 }`，使首帧即无系统标题栏，避免启动时闪一下原生标题栏。
- 新增共享 `TitleBar` 外壳（`packages/app/src/desktop/TitleBar.tsx`），承载品牌、页面名、搜索与账号动作；原 `Topbar.tsx` 降为标题栏内的内容行，86 高度收回 48。
- 侧栏去掉顶部品牌，导航从标题栏下沿开始；品牌移入标题栏左侧，位于窗口控件让位后的安全区内。
- 左右安全区取自 `titleBar().left` / `titleBar().right` 再追加共享内距，随平台、全屏与原生控件的占用宽度变化；Linux 改无边框后该值为 0，右侧改由自绘按钮组占用。
- 影院／安静观看态：标题栏退化为一条 48 高的透明拖拽带，品牌、页面名、搜索与账号隐藏，窗口控件仍浮于其上。
- Linux 运行时改 `window.set({ frame: "none" })` 去掉系统边框，标题栏末端自绘最小化／最大化／关闭三个按钮（各标 `desktop={{ windowControl }}`），窗口改由八条 `desktop={{ windowResize }}` 缩放边缩放；macOS／Windows 保留原生 frame 与控件，不自绘。
- Linux 与 Web 的窗口由应用拥有一圈 1 point `border` token 可见边界，补足无边框窗口失去的系统阴影轮廓；全屏与保留原生 frame 的平台不绘制。
- 播放器画面高度常量按新的 chrome 高度同步收窄，并在 1180×780、1440×1000 复核。
- Web 目标没有自己的窗口，复用 Linux 的自绘控件行：同一套内容布局外加同一组最小化／最大化／关闭按钮，不参与窗口拖拽、不绘缩放边；浏览器自带标题栏仍在其上。

上游 [nsh#5412](https://github.com/longbridge/nsh/issues/5412) 计划提供 `titleBar.controls: "app"`（以最终发布 API 为准）；该 API 发布后，Linux 恢复默认 frame 并由 GTK CSD 提供阴影、圆角与缩放边，应用删除自绘边界和缩放边、保留自绘按钮。迁移条件与步骤记录在 `design.md` 与 `tasks.md` 6.2。

## Capabilities

### New Capabilities

- `desktop-window-chrome`: 桌面窗口外壳的自定义标题栏行为，包括 macOS／Windows 原生窗口控件避让、Linux 与 Web 的自绘控件行、拖拽与双击、全屏与影院态收束。

### Modified Capabilities

无。

## Impact

涉及 `apps/desktop/nsh.json`、`packages/app/src/desktop/`（`TitleBar.tsx`、`Topbar.tsx`、`DesktopShell.tsx`、`Sidebar.tsx`）、`packages/app/src/pages/player/layout.ts`、`DESIGN.md` 的 Layout 行。原文还列了 `design/prototype/visual-redesign-real/desktop.html`；该浏览器稿已于 2026-11-26 删除，理由见 DESIGN.md「没有第二份渲染」。

不触碰 `packages/ui` 公共组件契约（除既有 `Icon` 图标名），不改描边、颜色、控件尺寸档位，不修改 TV shell（Android 无桌面窗口），不重新引入 Go 或 vendored 上游源码。三端真机观察是验收门槛：macOS 与 Windows 未在真机跑过前，状态保持“已实现待真实验收”。
