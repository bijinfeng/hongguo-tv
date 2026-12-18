# Proposal

## Why

当前客户端页面的全部界面文案、日期格式、错误提示和无障碍名称都硬编码为简体中文（`packages/app` 与 `packages/ui` 约 1,300 行含中文文案，另有 Rust 侧派生的通知、季标签、兜底标题和同步错误文本）。非中文系统用户无法用自己熟悉的语言使用产品，新增文案也没有统一目录、类型校验和缺失检查。NSH 0.10 已内置 `nsh/i18n`（`locales/`、响应式 `t()`、生成式 key 类型、`setLocale()` 与 `Intl` 数据打包），现在具备统一引入的条件。

## What Changes

- 采用 NSH 内置 `nsh/i18n`，不新增第三方 i18n 运行时或自建字典层。首期提供简体中文（`zh`，源语言）与英文（`en`）。
- 共享文案只有一份维护源：`packages/app/locales/`（rust-i18n `_version: 2` 分区文件，中英文并列）。由于 NSH 只读取各 app 的 `nsh.json` 旁的 `locales/`，由 tooling 生成并校验 `apps/desktop/locales/`、`apps/tv/locales/`、`apps/harness/locales/` 三份副本（入库，漂移即失败）。
- 所有用户可见文案（页面、控件默认值、空／错／加载状态、确认与提示、占位符、无障碍名称）改为 `t()` 并进入共享目录；模块级静态表改为保存 key 或在渲染时求值；状态中的提示与错误改为保存 `{ key, params }` 或稳定错误码，语言切换后已显示的内容同步刷新。
- 设置新增语言偏好（跟随系统／简体中文／English，默认跟随系统），持久化到现有设置存储；Desktop 与 TV 的「外观」设置页提供切换入口；启动加载和切换时调用 `setLocale()`。
- 日期、时间与数字改用 `locale()` + `Intl`；内容发布时间保持源站中国时区语义，三个 app 的 `nsh.json` 增加 `timeZones: ["Asia/Shanghai"]`；播放时间码保持与 locale 无关。
- Rust 核心保持语言无关：上游内容（剧名、演员、简介、上游标签）原样展示不翻译；Rust 目前生成的界面派生文案（通知详情、季／集兜底标题、分类维度固定标签、同步错误等）改由 TSX 从结构化字段或稳定错误码本地化，后端 `message` 只作诊断，不直接充当产品文案。
- 测试与门禁：现有页面套件固定中文 locale；新增中英文切换、持久化、格式化和英文布局回归；`nsh check` 的缺失 key／占位符校验作为门禁；tooling 增加目录同步漂移、受支持语言列表一致性和 TSX 硬编码中文扫描。
- 更新 `docs/PRODUCT.md`、`docs/ARCHITECTURE.md`、`docs/ENGINEERING.md`、`docs/FEATURES.md` 与功能台账中的语言、边界和验证状态。

## Capabilities

### New Capabilities

- `app-localization`: 客户端页面国际化契约：共享文案目录与单一维护源、语言选择与持久化、语言回退与完整性、区域化格式、内容与 Rust 边界、测试与门禁。

### Modified Capabilities

无。现有 capability 的行为要求不因本变更改变；页面编排与视觉系统继续成立，文案语言作为新的横切能力由 `app-localization` 约束。

## Impact

- 代码：`packages/app/src/**`（页面、shell、store、状态与格式化模块）、`packages/ui/src/**`（内置默认文案与无障碍标签）、`packages/app/src/settings.ts` 与两端 `settings/appearance.tsx`、`packages/core-client` 中直接展示的 `Error.message` 调用点、Rust 派生展示字段的 DTO 与消费方。
- 新增物：`packages/app/locales/*.yml`（唯一维护源）、`apps/{desktop,tv,harness}/locales/*.yml`（生成副本）、`tooling/src/i18n.mjs` 与对应 tooling 测试、`apps/{desktop,tv,harness}/nsh.json` 的 `timeZones` 配置。
- 依赖与工具链：不新增运行时或开发依赖；沿用 NSH `>=0.10, <0.11`（`.nsh-version` 已为 0.10.0，本地工具链需先通过 `pnpm setup:tools`／`doctor` 确认支持 `nsh/i18n`）。
- 行为变化：默认语言改为跟随系统。系统语言为英文或其他尚无翻译语言的既有用户升级后将看到英文（此前固定中文）；中文系统用户保持中文。上游内容仍为源语言，不翻译。
- 契约：优先不改 DTO；确需把 Rust 派生的展示标签（如季标签、兜底标题、通知详情）交回 TSX 时，按 `crates/core` 单一编辑源更新 OpenAPI／TS 生成物。
- 范围外：`apps/site` 官网、`services/status` 运维页、开发者日志与诊断、繁体中文及其他语言、RTL 布局、Rust 后端内部文案本地化。
