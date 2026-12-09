# Target UI migration inventory

状态：迁移基线。本文只记录源码归属和迁移顺序；实现状态与验收证据仍以 `docs/feature-ledger.md` 为准。

2026-12-01 状态：外壳、NavStack renderer、浏览页面、账号／片库／设置、详情／演员和播放器季／选集均已有 `src/desktop/` 与 `src/tv/` 目标组合入口；`src/pages/` 中仍保留的端型判断属于共享渲染内核，继续按共享影响分类，直到对应分支进一步抽出。旧的共享 Home 入口已删除；未登记路径仍安全回退完整矩阵。

## 目标归属

| 归属     | 现有位置／目标位置                                                                                                           | 当前规则                                                   |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 共享     | `packages/app/src/store.ts`、领域状态、请求和动作                                                                            | 保留唯一业务状态拥有者；迁移前的混合页面仍按共享影响处理   |
| Desktop  | `packages/app/src/shell/DesktopShell.tsx`、`Sidebar.tsx`、`TitleBar.tsx`、`Topbar.tsx`；目标为 `packages/app/src/desktop/`   | 窗口栏、侧栏、键鼠输入和页面级滚动                         |
| TV       | `packages/app/src/shell/TvShell.tsx`、`TvHeader.tsx`、`tv-layout.tsx`、`tv-layout-metrics.ts`；目标为 `packages/app/src/tv/` | SafeFrame、DPAD 焦点、遥控输入和独立滚动                   |
| 公共控件 | `packages/ui/src/`                                                                                                           | 一个公共包；不复制 DesktopButton／TvButton，不持有业务状态 |
| 薄入口   | `apps/desktop/`、`apps/tv/`                                                                                                  | 只负责 mount、主题、宿主能力和目标测试入口                 |

## 当前混合迁移区

以下 38 个文件当前包含 `target === 'tv'`、`target !== 'tv'`、`props.tv` 或等价端型分支。它们在完成目标页面拆分前一律视为共享影响，不能被 CI 归类为单端改动。

- `packages/app/src/AccountLibrary.tsx`
- `packages/app/src/DetailExtras.tsx`
- `packages/app/src/PosterCollection.tsx`
- `packages/app/src/SearchForm.tsx`
- `packages/app/src/index.tsx`
- `packages/app/src/pages/Account.tsx`
- `packages/app/src/pages/Actor.tsx`
- `packages/app/src/pages/Calendar.tsx`
- `packages/app/src/pages/Detail.tsx`
- `packages/app/src/pages/Following.tsx`
- `packages/app/src/pages/History.tsx`
- `packages/app/src/pages/Notifications.tsx`
- `packages/app/src/pages/Player.tsx`
- `packages/app/src/pages/PosterPage.tsx`
- `packages/app/src/pages/Radar.tsx`
- `packages/app/src/pages/Rankings.tsx`
- `packages/app/src/pages/Reservations.tsx`
- `packages/app/src/pages/Search.tsx`
- `packages/app/src/pages/SettingsPage.tsx`
- `packages/app/src/pages/account/identity.tsx`
- `packages/app/src/pages/account/login-dialog.tsx`
- `packages/app/src/pages/home/CatalogSection.tsx`
- `packages/app/src/pages/home/ContinueSection.tsx`
- `packages/app/src/pages/home/HomeHero.tsx`
- `packages/app/src/pages/player/SeasonEpisodes.tsx`
- `packages/app/src/pages/rankings/RadarToolbar.tsx`
- `packages/app/src/pages/rankings/RankingsHero.tsx`
- `packages/app/src/pages/rankings/RankingsList.tsx`
- `packages/app/src/pages/rankings/RankingsToolbar.tsx`
- `packages/app/src/pages/settings/appearance.tsx`
- `packages/app/src/pages/settings/playback.tsx`
- `packages/app/src/pages/settings/updates.tsx`
- `packages/app/src/sections.ts`
- `packages/app/src/shell/ContentColumn.tsx`
- `packages/app/src/shell/PageScroll.tsx`
- `packages/app/src/shell/Pages.tsx`
- `packages/app/src/shell/poster-grid.ts`
- `packages/app/src/store.ts`

## 稳定自动化身份

页面迁移不得重命名或复用以下已有身份；新增目标组合使用业务身份而不是截图专用 selector：

- 主导航：`nav-home`、`nav-discover`、`nav-rank`、`nav-calendar`、`nav-mine`、`nav-settings`。
- 搜索与结果：`search-input`、`search-more`、`results`、`results-grid`、`search-back`。
- 页面与集合：`browse-section-*`、`navigation-page-*`、`drama-<id>` 及现有 `kind:id` 身份。
- 状态与恢复：`native-startup`、`focus-region-*`、`settings-save-error`、各页面已有 `testID`。

来源恢复继续由 `Store.rememberSource`、`focusGuard` 和现有 `primaryRef`／`noteFocusIntent` 所有；目标页面不得用本地 map、固定序号或新一套回源 ID 代替。

## 迁移顺序

1. 外壳、导航投影、页面滚动和设置布局。
2. Home、Discover、Search、Rankings、Calendar 等浏览页面。
3. Account、Mine、History、Following、Reservations、Notifications、Detail 和 Actor。
4. Player、SeasonPicker、SeasonEpisodes、CinemaStage 及跨页面返回／焦点恢复。

每批迁移必须保留现有 `testID`、业务 ID、来源 Map、请求取消、pending／失败语义和共享状态拥有者。目录移动完成并通过目标回归后，才允许把该目录交给 `ci-paths.mjs` 的单端分类。

## 维护规则

- 新增共享代码放入 `packages/app/src/shared/`，新 Desktop 编排放入 `packages/app/src/desktop/`，新 TV 编排放入 `packages/app/src/tv/`。
- 混合文件在迁移完成前不得通过命名或注释标记为单端文件。
- `packages/ui` 的基础控件和语义 token 继续共享；端型差异通过显式 props、主题或页面组合表达。
- 本清单不证明真实 macOS、Android TV、读屏、媒体解码或物理电视验收通过。
