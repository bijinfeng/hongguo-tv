# Design

## Context

见 [proposal.md](./proposal.md)。当前用户可见文本几乎全部以简体中文字面量写在 `packages/app/src` 与 `packages/ui/src`（约 1,300 行含中文的 TSX/TS），少量派生标签、错误和通知文案由 Rust crate 生成，日期与数量使用手写中文模板。Desktop、TV 与验收宿主各自拥有 `nsh.json`，但共享同一套 `packages/app` 与 `packages/ui` 代码；测试经 `nsh/test` 打开 app，共 108 个测试文件、229 处 `open()`。

NSH 0.10 已内置 `nsh/i18n`（rust-i18n 文件格式），约束与能力如下：

- 翻译文件放在 app 目录（`nsh.json` 同层）的 `locales/`，构建时读取并打包；`t(key, params)` 响应式，缺 key 时按「locale → 去末级子标签 → 英文 → `<locale>.<key>`」回退；`setLocale(tag | null)` 切换语言（`null` 跟随系统），`availableLocales()` 列出目录语言；`Intl` 默认跟随 `locale()`。
- `nsh check` 依据 `locales/` 生成 `.nsh/types/nsh/translations.d.ts`（key 与 `%{name}` 参数类型），并对缺失 key、占位符不一致给出警告；`nsh test` 默认以 `en-US` 打开 app，可通过 `open(entry, { locale })` 指定。
- `Intl` 数据默认覆盖翻译目录语言加英文；命名时区需在 `nsh.json` 的 `timeZones` 列出；无 ICU 复数/选择语法，只支持 `%{name}` 插值。
- 仓库工具链要求 `nsh --version` 等于 `.nsh-version`（0.10.0）；`.nsh/` 为生成物、不入库。

## Goals / Non-Goals

**Goals:**

- 单一文案源，三个 app 目录（`apps/desktop`、`apps/tv`、`apps/harness`）自动获得一致的 `locales/`，漂移可被检查拦截。
- 用户可见文案全部经 `nsh/i18n` 在渲染期求值；语言切换不重挂、不残留旧语言文本（包括已显示在界面上的错误/提示）。
- 设置中提供系统/简体中文/English 选择并持久化；默认跟随系统；`Intl` 日期、时间、数字与复数随语言正确呈现。
- 清晰的文案所有权边界：上游内容原样展示；UI 自有文案与错误映射在 TSX；Rust 保持语言中立。
- 现有行为测试可确定性固定中文；新增本地化与英文布局回归；工具层能阻止新增未翻译的可见中文。

**Non-Goals:**

- 不翻译上游内容（剧名、演员名、简介、标签、上游分类名、上游给出的发布时间文本）与品牌名“红果”。
- 不做官网 `apps/site`、维护者状态页 `services/status`、应用商店元数据或原生 app 显示名的本地化。
- 不引入第三语言、RTL 布局或 `addTranslations` 运行时语言包；目录结构支持后续追加语言。
- 不翻译开发日志、诊断事件与控制台输出；不把 locale 传入 Rust 协议或 HTTP API。

## Architecture

```mermaid
flowchart LR
  Src["packages/app/locales/*.yml (zh + en, 唯一源)"] --> Tool["tooling i18n:sync / i18n:check"]
  Tool --> D["apps/desktop/locales"]
  Tool --> T["apps/tv/locales"]
  Tool --> H["apps/harness/locales"]
  D --> Build["nsh check/build: 生成翻译类型、打包目录与 Intl 数据"]
  T --> Build
  H --> Build
  Build --> App["packages/app + packages/ui: 渲染期 t() / Intl"]
  Pref["Settings.language (system | zh | en)"] -->|加载 / 修改 / 重置| SetLocale["setLocale(null | tag)"]
  SetLocale --> App
  SetLocale --> Intl["locale() / localeSettings()"]
```

## Decisions

### 1. 使用 NSH 内置 `nsh/i18n`，不自建或引入第三方库

- 理由：无需新增依赖；`t()` 与视图响应式联动；构建自动打包翻译与 `Intl` 数据；`locales/` 自动生成 key/参数类型并由 `nsh check` 校验缺失 key 与占位符；`nsh test` 的 `locale` 选项可直接测试。自建字典或 i18next/FormatJS 无法获得类型生成与 NSH 构建/`Intl`/测试集成，还要额外处理响应性与打包。
- 约束：仅支持 `%{name}` 插值，无 ICU 复数/选择。数量敏感文案优先使用不依赖语法复数的措辞（如 `Episode %{episode}`、`Episodes: %{count}`），必须变格时在 TSX 用 `Intl.PluralRules(locale()).select(n)` 选择对应 key；禁止把翻译片段拼接成句子。

### 2. 唯一文案源在 `packages/app/locales/`，生成到各 app 的 `locales/`

- 文件格式用 `_version: 2` 的 YAML，按领域拆文件（如 `common.yml`、`ui.yml`、`settings.yml`、`player.yml`、`account.yml`、`pages.yml`、`errors.yml`，随规模再分），每个 key 并列 `zh:`/`en:`，便于并排维护与检查缺项。key 描述稳定意图（如 `settings.appearance.language.label`），不取名源文案或屏幕位置；整句使用 `%{name}` 参数。
- 生成物：`apps/desktop/locales/`、`apps/tv/locales/`、`apps/harness/locales/` 由 `tooling` 的 `i18n:sync` 从唯一源精确复制（删除多余文件），并提交到仓库。提交的原因：`nsh check`/`build`/IDE 类型生成都直接读取 app 目录下的 `locales/`；干净检出必须不开同步命令也能构建与检查。
- 检查：`i18n:check` 比较文件集合与字节内容，接入 `verify:quick`/`verify`/测试门禁；`i18n:sync` 供修改目录后使用。`packages/app/locales/` 位于共享包路径下，已天然进入 fmt/lint/CI 全矩阵；若格式化器涉及 YAML 需同步更新 `fmt` 配置避免改写生成物。
- 备选与放弃原因：
  - 各 app 手工维护目录：三份内容漂移，Desktop/TV/harness 文案不一致。
  - 符号链接：Windows 检出与打包产物对 symlink 支持不可靠，`nsh package` 收集文件也不保证跟随。
  - 运行时 `addTranslations`：失去 `locales/` 的类型生成、自动打包与 `Intl` 语言数据推断，等于重造加载层。

### 3. 首期语言标签用 `zh` 与 `en`

- `zh` 是源语言（简体中文），`en` 是英文。NSH 语言匹配会尝试请求 locale 及其去末级子标签的前缀，因此 `zh` 覆盖 `zh-CN`/`zh-SG`/`zh-Hans`，`en` 覆盖 `en-US`/`en-GB`。后续追加繁体只需新增 `zh-Hant` 目录，不影响现有 key。
- 已知取舍：首期 `zh-TW`/`zh-HK` 用户会显示简体中文（匹配到 `zh`）；可接受，繁体作为后续语言包。英文是最终回退，所以英文目录必须完整；`nsh check` 对缺失 key 与 `%{name}` 不一致的警告按工程规则必须清零。
- `nsh.json` 增加 `"timeZones": ["Asia/Shanghai"]`（desktop/tv/harness 三处），因为原生 `Intl` 只接受列出的命名时区。无需 `locales` 字段：不列时 `Intl` 数据自动取翻译语言（`zh`、`en`）加英文；仅当格式化语言与翻译语言不同才需要显式列出。

### 4. 语言偏好与设置页

- `Preferences` 增加 `language: LanguagePreference`，`LanguagePreference = 'system' | 'zh' | 'en'`，默认 `'system'`。`readPreferences` 按字段校验：缺失或未知值回落 `'system'`，旧的设置 JSON 无需迁移即可读取；旧版本应用忽略未知字段，可安全降级。
- `Settings` 暴露 `language` accessor 与 `setLanguage(value)`；`SettingsOptions` 增加 `applyLocale?: (value: LanguagePreference) => void`，默认 `(value) => setLocale(value === 'system' ? null : value)`，与现有 `applyColorScheme` 同构。在加载完成（含空存储/损坏值与重置）后、以及每次修改时应用，使 `locale()`、`t()`、`Intl` 与方向一起更新。测试通过注入 `applyLocale` 观察调用。
- 设置 UI 放在“外观”分区：Desktop 用 `Select`（主题行的紧凑下拉），TV 用 `ToggleGroup`（遥控器无需弹层）。选项为跟随系统（当前语言文案）、简体中文、English；语言名称作为各目录自身的 `language.name` 键，用 `t('language.name', { locale: 'zh' })` 读取其本语言名称，避免在英文界面把中文选项写成 “Chinese”。testID 使用 `settings-language-row`、`settings-language`、`settings-language-{system,zh,en}`。
- 默认跟随系统是可见行为变化：中文系统用户不变，其他系统用户升级后默认英文，可随时切回简体中文。

### 5. 渲染期翻译与状态中的本地化描述符

- 规则：`t()` 必须在渲染期（JSX、computed、视图辅助函数）调用，不能把翻译结果存入模块级常量或 signal。模块级选项表（`settingsPanels`、`themeOptions`、`playbackRateOptions`、`accountCountries` 等）保存 `TranslationKey` 或由函数在渲染期生成；`TranslationKey` 由生成的类型提供，拼写错误在 `nsh check` 阶段失败。
- 状态中已有的用户可见消息（`error`、`warning`、`localError`、`operationMessage`、确认弹层文字等）改用本地化描述符，而非事件发生时求值的字符串：

  ```ts
  // 示意：集中放在 packages/app/src/i18n.ts
  export type LocalizedText = {
    key: TranslationKey;
    params?: Record<string, string | number>;
  };
  export function text(key: TranslationKey, params?: LocalizedText['params']): LocalizedText;
  export function resolveText(value: LocalizedText | undefined): string;
  ```

  视图渲染时调用 `resolveText(signal())`，内部读取 `t`；语言切换会触发重渲染，已显示的错误/提示随之更新。错误状态可存 `{ code, operationKey }` 之类的稳定描述，由 `errorMessage` 返回描述符再在视图解析。
- `error-messages.ts` 由「code → 中文原因」改为「code → `TranslationKey`」，`errorMessage(error, operationKey)` 返回描述符；操作名同样用 key。移除基于中文前缀的判断（如 `settings.ts` 的 `error().startsWith('设置未能读取')` 改为显式失败状态/错误种类）。
- 纯格式化辅助函数（`format.ts`、`calendar.ts`、`episode-model.ts`）在渲染期读取 `locale()`/`t()`（响应式）；若其结果要存入状态，则返回描述符。开发日志、diagnostics 仍保留普通字符串，不走目录。

### 6. 格式化改用 `Intl`

- `format.ts` 的时间函数改用 `Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Shanghai', ... })`，并按 `localeSettings().hourCycle` 传 `hourCycle`，保留内容源的中国时区语义。日历日期标签（`calendarDateLabel`、`calendarPublishLabel`）改为整句 key + `Intl` 参数，不再手写 `M月D日` 或拼 `今天 ·`。
- 数字、排名、集数等用 `Intl.NumberFormat(locale())`；`mm:ss`/`h:mm:ss` 播放时间码与 locale 无关，保持原样。日期/数量不得再用字符串加法拼接文案。
- 注意点：现有 `unixStampLabel` 与 `chinaTimeLabel` 的偏移计算存在重复加时区偏移的嫌疑，替换为 `Intl` 前先用契约 fixture（`schedule_publish_time` 等）确认真实期望值并用测试锁定，避免顺手改变既有显示时间。

### 7. 内容与 Rust 边界

- 上游内容（剧名、演员名、简介、标签、上游分类 `show_name`、`publish_text` 等）与品牌名“红果”按返回值展示，不进目录。
- Rust 保持语言中立：不向协议传 locale，也不在 crate 内调用 `t!`（HTTP 验收与原生共用同一核心，单请求无 surface 语言；翻译只在 TSX 拥有视图的地方进行）。界面自有的派生标签由 TSX 从结构化字段生成，需处理以下现有来源：
  - 通知详情：`pages/Notifications.tsx` 目前直接展示后端 `NotificationItem.message`（`更新至第N集`/`已上线`）并用中文字符串比较去重（`notificationRepeatsEpisode`）。改为由 `kind` + `episode` 生成目录文案；后端 `message` 不再是产品文案（可保留供诊断/兼容）。
  - 季/集兜底标签与建议元数据：`seasons.rs` 合成 `第N季`、`parse.rs`/`directory.rs` 合成 `第N集`、`suggestions.rs` 合成 `全N集` 并拼进 metadata 文本。由 TSX 根据 `season_index`/集序号/集数生成；若 DTO 只有拼接后的文本（如建议 metadata），按需增补结构化字段并重新生成 OpenAPI/TS 契约，禁止解析显示文本。
  - 兜底标题：`parse.rs`/`rankings.rs`/`actor_works.rs` 的 `未命名短剧`、`未知演员`。优先让 DTO 表达缺失/空值并由 TSX 展示本地化兜底；若短期不能改契约，TSX 识别已知占位值后替换为目录文案，并把契约清理列为后续项。
  - 分类固定标签：`category.rs` 的维度名（体裁/主题/设定/背景/推荐/受众/时间/状态）与状态值（已完结/连载中）改为 TSX 按稳定维度/状态 key 映射；上游返回的选项名保持原文。
  - 后端错误文案：UI 显示依据稳定 `code` 的目录文案；`LibrarySyncNotice` 的 `sync.error`、`account-state.ts`、`search-catalog.ts`、`search-suggestions.ts`、`watch-statistics-state.ts`、`providers.tsx`、`updates-host.ts`、`NativeApp.tsx`、`updates.ts` 等直接展示 `.message` 的位置逐项改为按 code/状态映射，原始 `message` 仅进日志/诊断或折叠详情。缺少稳定 code 的字段在契约中增补或退回本地化的通用失败文案。
  - 解析逻辑中对上游中文标记的识别（`seasons.rs` 的“第…季”、`discovery.rs` 栏目名、`passport/client.rs` 验证提示、`parse.rs` 状态词）属于内容解析，不是界面文案，保持原样。

### 8. 测试与护栏

- 固定既有套件为中文：新增测试辅助入口（如从 `@hongguo/app/testing/open` 导出包装 `open`，默认注入 `locale: 'zh-CN'`，允许显式覆盖），把现有产品/宿主套件的 `open` 迁移到该入口（或等价地在 `open` 参数中补 `locale`）。`nsh test` 默认 `en-US`，不固定的既有中文断言会在加入 `en` 目录后失败。
- 新增本地化套件：分别以 `zh-CN` 与 `en-US` 打开 app，验证系统语言跟随、设置切换即时更新（含已显示错误/提示）、重启持久化、重置回系统、非法存储值回落、日期/数字/时区/小时制格式与关键页面文案；用 testID 定位控件，文案断言只放在本地化测试中。
- 工具层测试：`i18n:check` 漂移与多余文件检测；`availableLocales()` 与设置语言列表一致性；硬编码中文扫描针对 `packages/app/src` 与 `packages/ui/src` 的 JSX 文本与字符串字面量（忽略注释，允许名单覆盖日志、诊断与测试代码），并自测注入一条中文可见字面量会失败。
- `nsh check` 对缺失 key/占位符不一致的警告按工程约定清零，检查输出进入验证证据；`nsh check`/`build` 分别在 desktop 与 tv 目标运行。
- 英文布局：用 `ui:test`/视觉检查覆盖 Desktop 与 TV 的设置、导航、首页卡片、播放器控件、空/错状态在英文下的换行/省略/溢出与焦点顺序，确保可访问名称保留完整文案；不新增截断后不可读的固定宽度。
- 验收：真实 Desktop 入口与 Android TV（按台账的模拟器/真机边界）用真实数据分别走查中英文关键流程，记录宿主、locale、数据来源与未验限制；`ui:preview`/headless 结果不替代真机验收。

## Terminology

以下为 2026-12-17 确认的首期英文规范词。英文目录、错误文案、无障碍名称和新 key 域前缀统一使用该表；同一对象在导航、按钮、状态、错误与无障碍名称中保持同一词根，不把内部词（`show`、`series`、`provider`、`reservation`）带入界面。新增术语先补入此表再进入目录。

### 领域与内容

| 中文 | English | 用法与变体 |
| --- | --- | --- |
| 红果／红果短剧 | 红果／红果短剧 | 品牌不翻译，英文句子中也保留中文品牌名，不改写为 Hongguo |
| 短剧 | Drama（复数 Dramas） | 界面统一称呼，不用 show／series；与 `Drama` 类型一致 |
| 季／集／选集 | Season／Episode／Episodes | `第 N 季` → `Season %{season}`；`第 N 集` → `Episode %{episode}`；`共 N 集` 用数量中性写法或 `Intl.PluralRules` |
| 简介 | Synopsis | `展开简介`／`收起简介` → Show synopsis／Hide synopsis；`暂无简介` → No synopsis yet |
| 演员 | Actor（复数 Actors） | 详情页演员分区标题用 Cast；演员页标题用 Actor |
| 相关作品 | Related works | 详情页相关剧目分区 |
| 已完结／连载中 | Ended／Ongoing | 剧集状态；`已完结` 也是追更按钮的禁用态标签 |
| 未开放 | Locked | 锁定集，如 `Episode 2 · Locked` |
| 上线 | Release／Released | `已上线` → Released；`待上线` → Upcoming；`未上线` → Not yet released；`上线时间待公布` → Release time TBA；`X 上线` → Releases %{time} |
| 暂不可用／来源不可用 | Unavailable／Source unavailable | 与 `未开放`（Locked）区分；不使用 disabled 描述内容状态 |

### 导航、页面与操作

| 中文 | English | 用法与变体 |
| --- | --- | --- |
| 发现（桌面首页） | Discover | 桌面一级入口与页面标题 |
| 精选（TV 首页） | Featured | TV 一级入口 |
| 找剧 | Browse | 桌面／TV 的找剧入口；覆盖搜索、新剧与日历归属域 |
| 搜索／搜索记录／最近搜索 | Search／Search history／Recent searches | 搜索占位符：Search dramas and actors |
| 排行榜／榜单 | Rankings | 桌面叫排行榜、TV 叫榜单，英文统一 Rankings |
| 上新日历／上新／新剧 | Release calendar／Releases／New releases | 桌面页标题 Release calendar；TV 短标题 Releases；新剧视图 New releases |
| 我的／我的片库／我的账号 | Me／My library／My account | TV 一级入口 Me；`我的片库` 分组 My library |
| 观看记录／观看统计 | Watch history／Watch stats | 不把 `观看记录` 简写为 History；`收起统计` → Hide stats |
| 收藏／已收藏／取消收藏 | Favorite／Favorited／Remove from favorites | 页面与列表标题 Favorites |
| 追更／已追更／取消追更 | Follow／Following／Unfollow | 页面与导航用 Following，动作用 Follow，状态用 Following |
| 预约／已预约／取消预约 | Remind me／Reminder set／Cancel reminder | 页面与导航用 Reminders；`尚未开放预约` → Reminders aren't open yet；内部 DTO 仍叫 reservation |
| 更新提醒 | Notifications | 页面与导航；避免与软件更新 Updates 混淆 |
| 内容源／来源／插件 | Source／source／Plugin | 设置面板标题 Sources；`来源不可用` → Source unavailable；内部 DTO 仍叫 provider |
| 继续观看／立即观看／重新观看／重播 | Continue watching／Watch now／Watch again／Replay | — |
| 播放／暂停／下一集／上一集 | Play／Pause／Next episode／Previous episode | — |
| 清晰度／倍速／音量／静音／全屏 | Quality／Speed／Volume／Mute／Fullscreen | — |

### 设置、账号与更新

| 中文 | English | 用法与变体 |
| --- | --- | --- |
| 设置／外观／播放／内容源／账号／本机数据／诊断数据／关于 | Settings／Appearance／Playback／Sources／Account／On-device data／Diagnostics／About | 设置面板与分区标题 |
| 界面主题／跟随系统／深色／浅色 | Theme／System／Dark／Light | 选项标签用 System；句内表述用 follows the system |
| 简体中文／English | 简体中文／English | 语言选项的本语言名称由各目录自己的 `language.name` 提供，不随当前界面语言翻译 |
| 自动播放下一集／记住播放位置／默认倍速／安静观看 | Autoplay next episode／Remember playback position／Default speed／Focus mode | 安静观看说明：Hides the sidebar and top bar during playback, leaving only the video and controls. |
| 恢复默认设置 | Restore default settings | 按钮与确认框标题 |
| 发送诊断数据 | Send diagnostic data | 设置开关标签；面板名为 Diagnostics |
| 自动更新／检查更新／应用更新／更新说明 | Automatic updates／Check for updates／App updates／Release notes | 软件更新语境用 Updates；`更新提醒` 固定为 Notifications |
| 构建版本／开源许可 | Build／Open-source licenses | 关于页 |
| 登录／退出登录／未登录／已登录 | Sign in／Sign out／Not signed in／Signed in | 不用 Login／Logout |
| 登录方式／扫码登录／手机号登录／验证码 | Sign-in method／Sign in with QR code／Sign in with phone number／Verification code | `使用 App 已有验证码` → Use code from the app |
| 账号与同步／同步／已同步／尚未同步／立即同步／重试同步 | Account & sync／Sync／Synced／Not synced／Sync now／Retry sync | 进行中 Syncing |
| 本机／云端 | on-device／cloud | 修饰语用 on-device（On-device data）；句内用 this device；`云端` 用 cloud |
| 清空／移除／重试／刷新／取消／确认／返回／关闭 | Clear／Remove／Retry／Refresh／Cancel／Confirm／Back／Close | 通用动作 |

Key 域前缀采用表中英文词根（`favorites.*`、`following.*`、`reminders.*`、`history.*`、`notifications.*`、`sources.*`、`settings.*`、`player.*`、`updates.*`、`errors.*` 等）；内部模块与 DTO 名（`reservation`、`provider`、`quietWatching` 等）不随界面术语改名。

## Risks / Trade-offs

- [缺 key 直接显示 `<locale>.<key>`] → `nsh check` 警告清零 + 英文目录完整性测试，CI 失败优先于上线。
- [大量机械提取中出现漏网中文或错 key] → 按领域分批提交、每批同时补 `zh`/`en`；硬编码中文扫描兜底；类型化 key 与参数由 `nsh check` 校验。
- [既有测试默认 `en-US` 导致中文断言大面积失败] → 先引入固定 `zh-CN` 的测试入口并迁移，再提取文案；本地化测试专门覆盖英文。
- [英文（及未来德/芬语）文本更长导致截断或焦点问题] → 允许换行/省略并保留完整可访问名称；针对 Desktop/TV 关键页面做英文视觉与焦点回归。
- [NSH 0.10 工具链] → 本机已升级并验证 `nsh 0.10.0`：重装 `android`/`web` runtime，`nsh update nsh-longbridge` 重新解析到锁定 rev，`pnpm doctor:workspace`、`pnpm setup:workspace` 与三端 `nsh check` 通过。换机器仍按 `.nsh-version` 安装并先跑 `doctor`；如升级 CLI 后发现 nshm 锁文件指向旧缓存快照，运行 `nsh update <name>` 重新解析。
- [中国时区时间偏移的既有实现细节] → 替换为 `Intl` 前先用 fixture 核对实际显示语义并补测试，避免把潜在偏移问题带入或静默改变时间。
- [无 ICU 复数规则] → 文案用数量中性表达或在 TSX 用 `Intl.PluralRules` 选 key；评审时检查中英文参数与语序。
- [`Intl` 数据体积] → 仅随目录语言与 `Asia/Shanghai` 打包（每语言约数 KB），可接受；不额外列出无关 `locales`/`timeZones`。
- [`zh` 覆盖繁体变体] → 首期 `zh-TW` 用户看到简体；后续加 `zh-Hant` 目录即可，无需改架构。
- [生成文案副本可能被手改] → 文件头与 `i18n:check` 漂移门禁；文档注明只改 `packages/app/locales/`。
- [`.nsh` 类型生成时机] → 编辑目录后需运行 `nsh check`/`dev` 刷新生成的 `translations.d.ts`，编辑器在有 `.nsh` 后给出 key 提示。

## Migration Plan

1. **基础设施**：确认 NSH 0.10 工具链；新增 `tooling` 的 `i18n:sync`/`i18n:check` 与根脚本并接入验证；建立 `packages/app/locales/` 骨架与三 app 生成目录；各 app `nsh.json` 增加 `timeZones`；新增 `packages/app/src/i18n.ts` 描述符工具；测试 `open` 包装默认 `zh-CN` 并迁移既有套件；`nsh check`/测试验证目录同步与类型生成。
2. **设置与语言偏好**：`settings.ts` 增加 `language` 与 `applyLocale`；Desktop/TV 外观设置页加语言行；单测覆盖默认、切换、持久化、重置与非法值；此时英文目录可先只含已提取 key，交付前必须补全。
3. **共享文案提取**：`packages/ui` 默认文案与可访问名称、`packages/app` 的 `error-messages`、`format`、store/shared 与各状态模块；将状态消息改为描述符，移除中文前缀判断；同步补全 `zh`/`en` 两侧 key。
4. **页面文案提取**：按领域提取 shell/导航、首页/发现/搜索/日历/榜单、详情/演员、播放器、历史/收藏/追更/预约/通知、账号/登录、设置、更新；每批同时写入中英文并跑对应回归。
5. **Rust 派生文本与错误映射**：通知详情、季/集/建议兜底、未命名标题、分类固定标签、原始错误消息展示点逐项迁移；需要的 DTO 增补走 core → OpenAPI/TS codegen 与双端契约测试。
6. **测试、护栏与文档**：硬编码中文扫描、英文布局回归、真实宿主机验收；更新 `docs/PRODUCT.md`、`docs/ARCHITECTURE.md`、`docs/FEATURES.md`、`docs/ENGINEERING.md`、`docs/feature-ledger.md` 与 `docs/DESIGN.md` 中的语言/文案约定。
7. **回滚**：目录与设置字段为增量；旧版本应用读取设置时忽略 `language`，可安全回退到旧构建。若需分批发布，可在提取完成前保持默认 `'zh'`，完成后再把默认切到 `'system'`。

