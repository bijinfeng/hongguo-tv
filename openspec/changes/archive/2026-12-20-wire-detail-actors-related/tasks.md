# Tasks

## 1. Complete detail contract and parsing

- [x] 1.1 Implement bounded inline/deferred actor and related parsing with independent SeriesDetail DTO, compatible minimal APIs, shared HTTP/native routing and generated exports; verify parser/client/transport regression tests and codegen --check, and document the wire boundary.

## 2. Shared detail ownership and composition

- [x] 2.1 Distinguish complete metadata from episodes-only input, preserve current usable episodes, fence cache writes and expose retry; verify complete-empty, episodes-only, invalid, source/season, lifecycle and late-read state regressions.
- [x] 2.2 Compose actor names/actions and virtualized related works after episodes using shared UI; verify every valid item, hidden empty sections, long labels and guarded exact source return, and document layout/motion inventory.

## 3. Integration acceptance and delivery

- [x] 3.1 Accept shared production pages against current real anonymous data through the formal entry, then exercise boundary cases with explicit HTTP fixtures in the harness/macOS and the TV input adapter, covering actor and related layered return, later items, empty/long data and season changes in light/dark and large text; record actual screenshots and limitations with independent functionality and visual review.
  - 2026-12-20 工作区（基线 `a2cc77cde`）：Web harness 真实匿名流程 `cargo xtask host live-discovery web --anonymous-live` 通过（`artifacts/live-discovery/2026-12-20T09-58-06-551Z`，light/dark：聚合搜索→日历条目 `7719519702963211289`→详情→演员→演员作品→分层返回，无写操作且搜索记录持久化）；真实上游该条目不返回相关作品或第二可播季，相关/季/长名/只读演员由 fixture 覆盖。Web 夹具矩阵 `cargo xtask host detail-extras web` 4/4 通过（`artifacts/detail-extras-ui/web/2026-12-20T09-48-07-464Z`，1180/1440 × light/dark，演员与相关分层返回、后段条目、空/长数据、季切换、只读）。TV 适配器 `cargo xtask tv rankings run --suite detail-extras --profile all` 通过（`artifacts/rankings-ui/android-real-adapter/2026-12-20T10-08-58-695Z`，API34 arm64 AVD `hongguo-tv-api34-arm64`，light/dark/large-text 分别 53/53/54 项，恢复清理无错误）。修复了 fixture 的 `provider_id` 兼容、隔离 TV 工程 locale 复制与中文应用 locale、证书 BuildConfig 引号，以及 1.3 字号下演员作品卡超出可视区（`PosterCard` 紧凑卡也受视口高度约束）。限制：macOS 原生可见窗口因锁屏未运行；未覆盖物理电视、TalkBack 与真实多季/相关上游数据。独立复核了 Web/TV 演员与相关截图，未见布局或层级回归。
- [x] 3.2 Run strict OpenSpec validation and full project verification, reconcile ledger/roadmap/validation with final evidence, and create scoped local commits while preserving unrelated edits; verify clean task diff and report push state.

2026-12-20：3.1 已按上述 Web 真实匿名、Web 夹具与 TV 适配器证据完成并勾选；macOS 原生可见宿主仍因锁屏未运行，物理电视、TalkBack 与真实多季/相关上游数据保持开放。当前开放边界见[功能台账](../../../docs/feature-ledger.md)。
