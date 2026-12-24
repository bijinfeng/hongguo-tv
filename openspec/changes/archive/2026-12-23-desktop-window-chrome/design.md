# Design

## Context

See `proposal.md` — Why. Current desktop shell is `<DesktopShell>` = 176 侧栏 + 一个 `flex-1` 右列，右列里 `Topbar`（86 高）再叠 `Pages`。`apps/desktop/nsh.json` 目前只有一个 `window.defaultSize`，没有 `titleBar`，所以系统标题栏仍在。`apps/harness/App.tsx` 复用同一个 `DesktopShell`，因此任何外壳改动会同时作用于 Web 宿主。

设计形成时的 NSH 0.9.0 已确认这批能力存在（`apps/desktop/.nsh/types/`）。2026-12-17 升级到 0.10.0 后，Linux 改用下文记录的上游 `titleBar.controls: "app"` 迁移；本文其余内容是当时的决策依据。

- `WindowAttributes.titleBar: { style: "default" | "hidden", height?: number | null, controlsOffset?: Point | null }`
- `WindowAttributes.frame: "default" | "none"`：`none` 去掉系统边框连同其控件与缩放边，可运行时经 `window.set()` 切换
- `TitleBarArea { height, left, right }`，由 `titleBar()` 响应式返回；系统标题栏可见、非桌面端或无边框窗口时全为 0
- `desktop={{ windowDrag }}`：任意视图可作为拖拽区，内部输入框与带按压处理器的视图保持可点击
- `desktop={{ windowControl }}` / `desktop={{ windowResize }}`：把自绘视图当作系统窗口按钮命中 / 按某条边或角缩放窗口

`titleBar()` 的 `left` / `right` 是“控件实际占用宽度”，不是平台常量：macOS 红绿灯在左，Windows caption 在右，GTK 跟随 `gtk-decoration-layout` 可左可右。这是让位逻辑必须读它而不是写死平台判断的原因。Linux 的 GTK 控件不读应用的尺寸请求，`height` 只移动其位置（[#4927](https://github.com/longbridge/nsh/issues/4927)，官方结论为不提供度量 API），因此这一端改用无边框自绘。

## Goals / Non-Goals

**Goals:**

- 一条横贯窗口的标题栏，品牌、页面名、搜索、账号在 macOS／Windows 的原生控件与 Linux、Web 的自绘控件下都不被遮挡。
- 拖拽、双击最大化、右键窗口菜单、输入框可点这些系统行为全部保留。
- Linux 的窗口按钮尺寸与间距由应用决定，不再受 GTK 主题限制。
- 全屏与影院态有明确收束规则，且标题栏高度是唯一来源，播放器常量从它推导。
- Web 目标零窗口依赖：同一组件在 Web 下不依赖窗口 API，由应用自绘同一组窗口按钮，无安全区、不炸。

**Non-Goals:**

- 不在 macOS／Windows 上自绘窗口控件：这两端原生控件已与平台一致，frameless 只会带来缩放、Snap、DPI 与失焦态的重做。
- 不做 `controlsOffset` 微调（只在 macOS 红绿灯位置需要偏离居中时用），首版信任 NSH 居中。
- 不改 TV 外壳、不改 `packages/ui` 控件几何。

## Decisions

### 隐藏系统标题栏，frame 按平台

`nsh.json` 写 `window.titleBar: { style: "hidden", height: 48 }`，首帧即无系统标题栏。`frame` 保持默认；Linux 在运行时改为 `none`（见下条）。

- 保留 frame 换来：Windows 仍由 NSH 绘制 Win11 caption 按钮（含 Snap 布局悬停、DPI、失焦变暗、深色跟随）；macOS 仍由 AppKit 绘制红绿灯；Linux 在改 `none` 前保留窗口管理器缩放。
- 高度写进 `nsh.json` 而不是仅由组件决定，是为了首帧就无系统标题栏，避免启动闪一下原生标题栏。

### 标题栏高度 48

- 唯一来源是 `DESIGN.md §桌面公共外框` 与 `packages/app/src/desktop/title-bar-metrics.ts`；`nsh.json` 的 `titleBar.height` MUST 与它一致。
- 48 同时容纳标题栏内的 md 搜索框与账号动作，并给窗口控件留出垂直居中空间。

### Linux 自绘窗口控件与缩放边（官方替代路径）

- 起因：Linux 的 GTK 控件尺寸与间距由桌面主题决定，`titleBar.height` 只移动其位置，应用无法调整（[#4927](https://github.com/longbridge/nsh/issues/4927)，官方明确不提供度量 API，只把 `height` 不改变控件大小写进文档）。
- 做法：Linux 运行时 `window.set({ frame: "none", titleBar: { style: "default" } })` 去掉系统边框与原生控件，应用在标题栏末端自绘最小化／最大化／关闭三个按钮，各以 `desktop={{ windowControl }}` 标记；窗口改由八条 `desktop={{ windowResize }}` 缩放边缩放。
- 为什么还要把 `titleBar.style` 改回 `default`：`nsh-platform-linux` 在 `chrome::apply_title_bar` 里只要 `titleBar.style === "hidden"` 就无条件往 `GtkOverlay` 加一对 `gtk::WindowControls`，**不看 frame**；GTK 的 `update_window_buttons` 也不读窗口装饰状态。因此只设 `frame: "none"` 会让 GTK 覆盖控件和应用自绘按钮重叠。把 style 报成 `default` 后 NSH 走 `show_header` 分支移除该覆盖层；`frame: "none"` 仍让窗口无装饰、无系统标题栏，二者组合才是“完全自绘”。
- 按钮尺寸、间距与 hover 归应用（用官方控件尺度 token），平台仍完成按压、无障碍与窗口行为，不是纯视觉模仿。
- 只对 Linux 生效；macOS／Windows 走原生分支，避免重做各自的缩放、Snap、DPI 与失焦态。
- Web 宿主没有自己的窗口，复用同一个自绘控件行（`platform.os === "linux" || platform.os === "web"`）；它不绘缩放边，因为没有窗口可缩放。
- 代价：Linux 失去 CSD 圆角与阴影，窗口管理器缩放改由应用缩放边承担（见 Risks）；可见边界由下一条的 1 point `border` 补足。

### 无边框窗口的可见边界与上游迁移

- 现状：`frame: "none"` 在 Linux 上去掉 GTK CSD 的阴影、圆角与缩放边；Web 没有窗口。两者都没有系统边界，浅色桌面上应用会融进背景。`shadow` 属性只控制系统装饰的阴影，不能给无边框窗口补外投影。
- 短期：应用在窗口最外缘绘制 1 point 的 `border` token 边（`DesktopShell` 的 `WindowEdge`，`position: fixed; inset: 0; pointerEvents: none`），不占布局、不挡缩放边与页面按压；全屏不画，macOS／Windows 的原生 frame 已提供边框与阴影，不画。官方 gallery 的无边框 `DocumentWindow` 同样用 1 point border，这是无边框窗口的官方示例做法，不是 NSH 对普通窗口的外阴影 API。
- 长期：NSH [#5412](https://github.com/longbridge/nsh/issues/5412) 提案 `titleBar.controls: "system" | "app"`（以最终发布 API 为准），让应用在保留 GTK CSD 阴影、圆角、缩放边的情况下关闭 GTK overlay 控件。等该 API 发布并进入项目固定的 NSH 版本后，按 `tasks.md` 6.2 迁移：Linux 恢复 `frame: "default"`（删除运行时 `frame: "none"` 与 `titleBar.style: "default"` workaround），`titleBar` 保持 hidden、`controls: "app"`，删除自绘八条缩放边与 1 point 窗口边，改由系统 frame 提供；macOS／Windows 不变。
- 触发条件：升级 NSH 版本后 `titleBar.controls` 在 `.nsh/types` 中存在，并在真实 Linux 宿主上确认 CSD 阴影、圆角、缩放边和自绘按钮共存。

### 让位读 `titleBar()`，不判断平台

```
left  = titleBar().left  + contentGutter-ish 12
right = titleBar().right + 12
```

- `titleBar()` 在系统标题栏可见、非桌面、全屏无控件时返回 0，公式自然退化，无需分支。
- 用响应式读取而非启动时快照：全屏进出、GTK 布局切换都会改变占用宽度，读响应式值即自动跟随。
- 备选：按 `process.platform` 查表写 90 / 138 / 84。被否：Linux 用户可改按钮位置，写死会重叠或留大空白；且平台常量会随 NSH 版本漂移。
- Linux 改无边框后 `titleBar()` 的 `left`/`right` 为 0，让位退化为常规内距；右侧宽度改由自绘按钮组占用（见上条）。

### `TitleBar` 组件 + `Topbar` 降为内容行

- `<TitleBar>`（新）负责：整行拖拽、让位内距、48 高度、影院态收束；Linux 与 Web 上另绘最小化／最大化／关闭按钮组。
- `<Topbar>`（改）只负责内容：品牌、页面名、搜索、账号，横向排布，不再自带 86 高度与自己的 inset。
- 拆分理由：拖拽与让位是窗口语义，内容排布是页面语义。合成一个组件会让 Web 分支必须带一堆 `if (desktop)`。
- 影院态由 `TitleBar` 判断（复用 `DesktopShell` 已有的 `cinema()`），内容行整体不渲染，仅保留按钮组与拖拽带。

### 品牌从侧栏移到标题栏

- 红绿灯占用左上角，176 宽的侧栏顶部放不下品牌与红绿灯共存：实测会出现红绿灯 20、品牌 17、导航图标 33 三个互不齐的左边缘。
- 品牌移到标题栏左侧（原生控件安全区之后），侧栏成为纯导航。
- 备选：加宽侧栏到 232 让两者同行。被否：内容区变窄 56px，且 15%→20% 的轨道占比过高。

### Web 走同一组件、同一自绘控件行

`<TitleBar>` 以 `platform.os` 选择分支（`nsh`）：

- 桌面（macOS／Windows）：`windowDrag` 开，读 `titleBar()` 让位，控件归平台，`boxShadow` 等窗口级效果交给宿主。
- Linux 与 Web：走同一个自绘分支（`platform.os === "linux" || platform.os === "web"`）。Linux 无边框故系统不提供控件，Web 宿主没有窗口故无控件可让位，两者都绘制同一组最小化／最大化／关闭按钮（`testID="window-controls"`），内容行取 `controlGap()` 常规内距，不读 `titleBar()`。
- 该分支在 `isAvailable` 之前判断：浏览器恒 `isAvailable === false`，原生窗口也可能尚未就绪，按窗口状态选择会永久停在回退分支。
- 影院态在 Web 与 Linux 下整条折叠到只剩按钮与拖拽带（与桌面一致）。
- 回退分支（`!isAvailable` 且非 Linux／Web 自绘，例如原生窗口尚未就绪）保留一条无按钮的普通顶栏。

## Risks / Trade-offs

- **[Linux 在不同 GTK 主题下控件条宽度差异]** → 只读 `titleBar().right`/`left`，不假设宽度；真机至少验两种主题与左右两种 `gtk-decoration-layout`。
- **[最小窗口宽度下标题栏内容溢出]** → 标题栏内不放大字号；搜索框按可用宽度收缩，账号与品牌不收缩；在 1180×780 与更窄宽度复核。
- **[双击最大化在 Linux 上依赖窗口管理器]** → 交给 `TitleBar` 的系统行为，不自实现；真机分别在有/无窗口管理器合成下观察。
- **[删除 86 顶栏影响播放器画面高度]** → `player/layout.ts` 的 `CHROME` 常量同步收窄，必须在 1180×780 与 1440×1000 两个尺寸重算，不能只在放大窗口下看。
- **[红绿灯在 48 内的实际垂直居中未验]** → 依赖 NSH 的居中实现，列入真机待验；若偏移，用 `controlsOffset` 修正而不是改标题栏高度。
- **[Web 与桌面共用组件导致桌面逻辑泄漏到浏览器]** → 所有窗口 API 经 `isAvailable` 守卫；Web 与 Linux 共用自绘按钮行，`windowControl`／`windowDrag` 标记在 Web 宿主下不产生窗口行为，spec 场景已写明。

## Migration Plan

1. 先加 `nsh.json` 的 `titleBar`，此时界面会出现“系统标题栏消失 + 原 86 顶栏仍在”的中间态，仅本地开发分支存在。
2. 落 `TitleBar` / `Topbar` / `DesktopShell` / `Sidebar`，同时改 `player/layout.ts` 常量，保证一次提交内 chrome 高度自洽。
3. 同步 `DESIGN.md` 的 Layout 行。（原第 3 步还同步 `design/prototype/visual-redesign-real/desktop.html`；该浏览器稿已于 2026-11-26 删除，视觉真相只保留 `DESIGN.md` 与产品代码。）
4. 回滚：还原 `nsh.json` 的 `titleBar` 键即回到系统标题栏；组件改动可独立保留（`TitleBar` 在系统标题栏下高度为 0，内容行退化为普通顶栏）。

## Open Questions

- Windows Snap 布局悬停区是否会覆盖标题栏右侧的账号按钮——需真机确认后可能微调右侧让位。
- macOS 在 48 高度内红绿灯的实际视觉居中是否与 NSH 描述一致。
