# Tasks

## 1. 工具链与文案目录基础设施

- [x] 1.1 确认本机 NSH 工具链（2026-12-17 已完成）：已升级到 `nsh 0.10.0` 并安装 `android`/`web` runtime，`nsh update nsh-longbridge` 重新解析到锁定 rev；`pnpm doctor:workspace`、`pnpm setup:workspace` 与三端 `nsh check` 通过，`.nsh/types/nsh/` 类型可生成；Rust 辅助工具版本与 `tooling/tools.json` 一致。
- [x] 1.2 建立唯一文案源 `packages/app/locales/`（`_version: 2` 的 YAML，按领域拆分，`zh`/`en` 并排），先写入 `language.name`、`settings.language.*` 等最小 key 集合；验证 `nsh check` 生成的 `translations.d.ts` 能对 `t()` 做 key 与 `%{name}` 校验、且对缺失 key 给出警告。
- [x] 1.3 实现 `tooling/src/i18n.mjs` 与根脚本 `i18n:sync`/`i18n:check`：从 `packages/app/locales/` 精确同步生成 `apps/desktop/locales/`、`apps/tv/locales/`、`apps/harness/locales/`（提交生成物，清理多余文件），并将 `i18n:check` 接入 `verifyReadOnly`/`verifyQuick`；验证：运行 `pnpm i18n:sync` 后三处生成物与源一致、重复运行无差异，篡改或新增多余文件时 `pnpm i18n:check` 失败，`node --test tooling/test/*.test.mjs` 有对应用例。
- [x] 1.4 在 `apps/desktop/nsh.json`、`apps/tv/nsh.json`、`apps/harness/nsh.json` 增加 `"timeZones": ["Asia/Shanghai"]`（不添加 `locales`）；验证 `nsh check` 通过且后续 `Intl` 日期测试能在原生与 Web 宿主运行。
- [x] 1.5 新增 `packages/app/src/i18n.ts` 本地化描述符辅助（`LocalizedText`、`text()`、`resolveText()` 及参数类型）并补单测；验证：描述符存储后在语言切换时由视图解析得到新语言文本，`nsh check` 类型通过。
- [x] 1.6 新增测试打开辅助入口（如 `@hongguo/app/testing/open` 导出默认注入 `{ locale: 'zh-CN' }` 的 `open` 包装），把 `packages/app/test` 与 `apps/{desktop,tv,harness}` 中既有产品套件的 `open` 迁移到该入口；验证：在只存在 `zh` 目录或加入 `en` 后，既有以中文断言的行为套件仍稳定通过。
- [x] 1.7 在 `docs/ENGINEERING.md` 记录 `i18n:sync`/`i18n:check` 命令、生成物归属与「只改 `packages/app/locales/`」规则；验证：文档中的命令与根 `package.json` 脚本一致且可在仓库执行。

## 2. 语言偏好与设置页

- [x] 2.1 扩展 `packages/app/src/settings.ts`：`Preferences.language`（`'system' | 'zh' | 'en'`，默认 `'system'`）、读取时校验非法/缺失值回落、`Settings.language`/`setLanguage`、`SettingsOptions.applyLocale`（默认 `setLocale(value === 'system' ? null : value)`）并在加载、修改、重置时调用；验证：注入 `applyLocale` 与假存储的单测覆盖默认、持久化、非法值回落、重置回系统。
- [x] 2.2 在 Desktop 设置“外观”页加入语言行（`Select`，testID `settings-language-row`/`settings-language`），选项为跟随系统、简体中文、English，标签从目录 key 读取；验证：Settings 套件验证选中项写回 `language`、`applyLocale` 被调用、禁用/错误状态与主题行一致。
- [x] 2.3 在 TV 设置“外观”页加入语言行（`ToggleGroup`，testID `settings-language-{system,zh,en}`），保持遥控器焦点/选中行为与主题行一致；验证：TV 设置套件覆盖切换与焦点。
- [x] 2.4 补充设置本地化回归：在 zh-CN 与 en 下覆盖默认跟随系统、设置切换立即更新界面、重启后持久化、重置回系统、非法存储值回退，以及 `t('language.name', { locale })` 显示各语言本名；验证：`pnpm ui:test`（或对应 `nsh test` 入口）中两种 locale 用例通过。
- [x] 2.5 更新 `docs/FEATURES.md` 设置契约与 `docs/PRODUCT.md` 语言承诺（默认跟随系统、可切换简体中文/English）；验证：文档描述与 2.1–2.4 行为一致。

## 3. 共享控件与共享状态文案提取

- [x] 3.1 提取 `packages/ui/src` 默认文案与可访问名称（搜索占位与标签、封面不可用、展开/收起简介、筛选空/清除、遥控键盘、下载进度、集数区间/选集、来源不可用等）到目录 key，保留品牌名“红果短剧”不翻译；验证：`packages/ui` 的扫描测试无未翻译中文，现有 UI 测试在固定 zh 下通过。
- [x] 3.2 改造 `packages/app/src/format.ts` 与 `packages/app/src/calendar.ts` 使用 `Intl.DateTimeFormat`/`Intl.NumberFormat`（`locale()`、`localeSettings().hourCycle`、`Asia/Shanghai`）和整句 key；核对中国时区偏移语义并补 zen/en 测试（含 `schedule_publish_time` 等 fixture、12/24 小时制、数字分组、`mm:ss` 时间码不变）；验证：对应单测与契约 fixture 测试通过。
- [x] 3.3 将 `packages/app/src/error-messages.ts` 改为稳定 code → `TranslationKey` 的映射，`errorMessage` 返回本地化描述符/错误种类；移除 `settings.ts` 等处的 `startsWith` 中文前缀判断；验证：zh/en 下常见 code、401/403/429/5xx 与未知错误测试通过。
- [x] 3.4 将共享状态中的用户可见消息（`library-state.ts`、`recent-searches.ts`、`follow-state.ts`、`reservation-state.ts`、`notifications-state.ts`、`account-state.ts`、`calendar.ts`、`watch-statistics-state.ts` 等）改为在状态中保存 `LocalizedText`/稳定错误描述、视图渲染时 `resolveText`；验证：显示错误后切换语言，错误文本立即变为新语言。
- [x] 3.5 将模块级选项表（`settingsPanels`、`themeOptions`、`playbackRateOptions`、`accountCountries` 等）改为保存 `TranslationKey` 或在渲染期求值，确保不缓存翻译结果；验证：切换语言后这些选项标签同步更新，`nsh check` 无类型错误。
- [x] 3.6 提取其余共享组件（`SearchForm`、`DetailExtras`、`FollowAction`、`ReservationAction`、`SeasonPicker`、`SignedOut`、`AccountLibrary`、`LibrarySyncNotice`、`LoadMore`、`NativeApp` 等）的可见文案与可访问名称；验证：这些文件的扫描无未翻译中文，相关套件在固定 zh 下通过。

## 4. 页面文案提取（Desktop / TV / 共享页面）

- [x] 4.1 提取 shell/导航/侧栏/顶栏/标题栏与设置各页（外观、播放、内容源、账号、本机数据、诊断、关于、更新）的可见文案与可访问名称（含 Desktop 与 TV 两套编排）；验证：`pnpm i18n:sync`、`nsh check` 零警告，相关套件与设置本地化用例通过。
- [x] 4.2 提取首页、发现、搜索、日历、榜单、分类、演员/作品页与其页面的可见文案；验证：同步目录后中英文断言与既有套件通过，扫描无残留。
- [x] 4.3 提取详情页、播放器页及播放器子模块（控件、选集/切季、PlayerActions、音量、播放窗口等）的可见文案与可访问名称；验证：相关套件通过且扫描无残留。
- [x] 4.4 提取观看记录、收藏、追更、预约、更新提醒、账号/登录页（Desktop/TV 两套）的可见文案；验证：相关套件通过且扫描无残留。
- [x] 4.5 提取更新弹层/内联提示/更新说明/更新控制器与 `NativeApp` 启动错误等可见文案；验证：更新相关套件通过。
- [x] 4.6 中英文术语表已在 `design.md`「Terminology」确认（2026-12-17）；提取英文目录时按该表统一用词，并在目录完成后做一次一致性审校；验证：同一中文术语在所有 key 中对应同一英文术语，评审记录写入变更或 PR 说明。已完成英文目录审校并按表修正 `Reminder released`、`Released`、`Watch history`、`Couldn't load seasons` 等用词。

## 5. Rust 派生文本与错误边界

- [x] 5.1 更新通知渲染：`pages/Notifications.tsx` 不再直接展示 `NotificationItem.message` 或用中文串比较去重，改由 `kind` + `episode` 生成目录文案；验证：通知套件在中英文下正确显示详情，英文界面不出现后端 `更新至第N集`/`已上线`。（页面渲染仅由 `kind` + `episode` 生成目录文案；后端 `message` 字段保留但新生成条目为空，只作兼容／诊断，不进入产品文案。）
- [x] 5.2 季/集兜底标签：季与集标签改由 TSX 根据 `season_index`/集序号与目录生成，Rust 不再合成 `第N季` 作为唯一来源（或以结构化字段表达缺失）；验证：季选择器/选集测试在 zh/en 下显示正确。
- [x] 5.3 建议元数据、兜底标题与分类固定标签：`suggestions.rs` 的 `全N集`、`parse.rs`/`rankings.rs`/`actor_works.rs` 的 `未命名短剧`/`未知演员`、`category.rs` 的维度与状态标签改由 TSX 本地化（需要时在 DTO 增补结构化字段并重新生成 OpenAPI/TS）；验证：`codegen` 漂移检查通过，相关契约与 UI 测试在 zh/en 下通过。（缺失标题和演员名改为空串、固定分类维度与状态标签改为空，显示由 `content-labels.ts` 与 TSX 分类选项本地化；契约、fixture、OpenAPI/TS 已更新。）
- [x] 5.4 审计并迁移直接展示后端 `.message`/`error` 的位置（`LibrarySyncNotice`、`account-state`、`search-catalog`、`search-suggestions`、`watch-statistics-state`、`providers.tsx`、`updates-host.ts`、`updates.ts`、`NativeApp.tsx` 等）到稳定 code/错误种类映射；缺少 code 的 DTO 增补后重新生成；验证：英文界面错误/同步失败只显示目录文案（可附 code），原始中文 message 不进入产品文案，诊断/日志仍保留原始信息。
- [x] 5.5 更新 `docs/ARCHITECTURE.md` 的文案所有权边界（Rust 语言中立、上游内容不翻译、派生标签与错误映射归 TSX）及受影响的契约说明；验证：文档与 5.1–5.4 实现一致。

## 6. 护栏、布局与真实宿主验收

- [x] 6.1 在 `tooling/test` 增加硬编码中文扫描测试，覆盖 `packages/app/src` 与 `packages/ui/src` 的 JSX 文本与用户可见字符串（忽略注释，allowlist 限定日志、诊断与测试），并接入验证流程；验证：自测脚本注入一条中文可见字面量会失败，改用 `t()` 后通过。
- [x] 6.2 新增跨端本地化回归套件（desktop/tv/harness）：以 `zh-CN` 与 `en-US` 打开，覆盖系统语言跟随、设置切换即时更新（含已有错误/提示）、重启持久化、重置、非法存储回落、可访问名称/占位符、日期/数字/时区/12–24 小时制；验证：`pnpm ui:test --target all` 与对应 `nsh test` 用例通过。（`SharedLocalization` 在 desktop/tv 目标与设置语言套件均通过。）
- [x] 6.3 增加目录完整性与语言列表一致性测试：`nsh check` 对两端零缺 key/参数不匹配警告，`availableLocales()` 与设置语言选项一致；验证：`pnpm check --target desktop`、`pnpm check --target tv` 输出无警告且测试通过。（`pnpm check` 覆盖 harness/desktop/tv，零警告；`availableLocales()` 断言与设置选项一致。）
- [x] 6.4 英文布局回归：在 desktop 与 TV 检查设置、导航/顶栏、首页卡片、详情、播放器控件、空/错状态在英文下的换行、省略、溢出、可访问名称与焦点顺序；验证：视觉/预览截图与交互测试无截断不可读或焦点丢失。（`registerLocalizationSweep` 覆盖 desktop／tv 的设置、导航／顶栏、首页、详情、播放器控件与搜索空／错误态，截图与交互／焦点断言通过；英文侧栏标签改为省略号并保留完整可访问名称与 tooltip。）
- [x] 6.5 真实宿主验收：按台账边界在 Desktop 与 Android TV（模拟器/真机）用真实数据分别以中文和英文走查关键流程，记录宿主、locale、数据来源与未验证限制到 `docs/feature-ledger.md`，并同步更新 `docs/PRODUCT.md`/`docs/ARCHITECTURE.md` 的最终行为说明；验证：台账证据行与文档描述一致。（macOS arm64 生产入口 `apps/desktop/App.tsx` + native Rust + 真实上游、Android TV API34 arm64 AVD 当前 debug APK + 真实上游：中英文设置切换／重启持久化／首页／搜索／详情及 TV 真实视频播放器中英文控件通过；台账已记录 Desktop 非聚焦窗口播放未复走与 TV 模拟器限制，PRODUCT／ARCHITECTURE 行为说明核对一致。）
- [x] 6.6 完整验证：运行 `pnpm check --target desktop`、`pnpm check --target tv`、`pnpm build --target desktop`、`pnpm build --target tv`、`pnpm ui:test`、`pnpm verify:quick`（或完整 `pnpm verify`），确认 `nsh` 版本为 0.10.0、`i18n:check` 无漂移、扫描测试与本地化套件全部通过；验证：命令退出码为零且日志无未处理警告。（2026-12-17 通过：`pnpm check`、`pnpm build --target desktop`、`pnpm build --target tv`、`pnpm ui:test`、`pnpm verify:quick`；`nsh` 0.10.0；`cargo test --locked -p hongguo-provider-hongguo -p hongguo-core -p hongguo-http-api` 通过。）
