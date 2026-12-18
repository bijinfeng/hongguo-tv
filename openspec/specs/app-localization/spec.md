# app-localization Specification

## Purpose

让桌面端、Android TV 与验收宿主共用同一套可切换、可持久化、可测试的界面语言与 locale 格式化能力，并把用户可见文案与上游内容、后端诊断文本清晰分开，保证切换语言后整个界面立即可读且布局成立。

## Requirements

### Requirement: User-visible text renders from translation catalogs

Desktop、Android TV 与验收宿主中所有用户可见文本 SHALL 通过翻译目录取值并在渲染时求值：页面标题、标签、按钮、占位符、空/错/加载状态、确认与操作提示、toast、可访问名称与日期标签都属于此列。`packages/app/src` 与 `packages/ui/src` 中 MUST NOT 保留硬编码的用户可见文案字面量；模块级选项表必须保存翻译 key 或在渲染时求值，状态不得缓存已翻译句子。

#### Scenario: Language switch updates visible copy in place

- **WHEN** 用户在设置中从简体中文切换为英文
- **THEN** 当前页面、既有错误提示、确认弹层与可访问名称一起显示英文，不需要重新挂载或重进页面

#### Scenario: Defaults inside shared controls are localized

- **WHEN** 搜索框、筛选清除按钮或封面占位在没有调用方传入文案时渲染
- **THEN** 其占位符、可访问名称与占位文案取自当前语言目录，而不是写死中文

#### Scenario: Option tables follow the language

- **WHEN** 语言切换发生在一个含模块级选项表的页面（如设置面板列表或主题选项）
- **THEN** 这些选项的标签随语言更新，而不是停留在模块加载时的值

### Requirement: Catalog languages and fallback

应用 SHALL 提供简体中文（`zh`，源语言）与英文（`en`）两套目录；每个 key 在两种语言中都 MUST 存在且 `%{name}` 参数一致，缺失 key、多余 key或参数不匹配 MUST 使检查失败。语言匹配遵循 NSH 回退顺序：请求 locale、去掉末级子标签的 locale、英文；`zh` 覆盖 `zh-CN`/`zh-SG`/`zh-Hans` 等简体变体，`en` 覆盖 `en-US`/`en-GB` 等英文变体。用户界面 MUST NOT 在正常流程中显示原始 key。

#### Scenario: Simplified Chinese system matches zh

- **WHEN** 系统首选语言为 `zh-CN` 且用户未指定应用语言
- **THEN** 界面显示简体中文目录，日期与数字也按中文格式输出

#### Scenario: Any English variant matches en

- **WHEN** 系统首选语言为 `en-GB` 或 `en-US` 且应用只有 `en` 目录
- **THEN** 界面显示英文目录，而不是回退到中文或显示 key

#### Scenario: Missing translation is caught before shipping

- **WHEN** 英文目录缺少某个中文目录已有的 key，或 `%{name}` 参数集合不一致
- **THEN** 类型检查/目录校验失败并指出该 key，而不是在界面上显示 `en.<key>`

### Requirement: Language preference with system following

设置 SHALL 在“外观”中提供语言选择：跟随系统、简体中文、English。选择 MUST 持久化到设备设置存储，默认跟随系统；显式选择 MUST 立即应用于文案、`Intl` 格式与布局方向；重置设置 MUST 回到跟随系统。存储中的未知或失效语言值 MUST 回退到跟随系统。应用启动读取到已保存选择后 MUST 应用该语言。

#### Scenario: First launch follows system language

- **WHEN** 应用在首选语言为英文的系统上首次启动且没有保存的语言设置
- **THEN** 界面以英文显示，设置页显示“跟随系统”被选中

#### Scenario: Explicit choice persists across restart

- **WHEN** 英文系统用户在设置中选择简体中文并重启应用
- **THEN** 重启后界面仍为简体中文，且语言选择为简体中文

#### Scenario: Reset returns to the system language

- **WHEN** 已显式选择英文的用户执行重置设置
- **THEN** 语言选择回到跟随系统，界面立即按系统首选语言显示

#### Scenario: Unsupported stored value is ignored

- **WHEN** 设置存储中的语言值不属于当前应用支持的语言或 `system`
- **THEN** 应用按跟随系统处理，不崩溃也不显示原始值

### Requirement: Locale-aware formatting

日期、时间、数字与依赖数量的文案 SHALL 通过当前 locale 的 `Intl` 能力格式化；时间格式 MUST 尊重设备的 12/24 小时偏好。内容源发布的时间戳 MUST 保持中国时区语义（`Asia/Shanghai`），不因用户本地时区而改变含义；播放时间码（`mm:ss`/`h:mm:ss`）保持与 locale 无关。数量文案 MUST 整句翻译；需要语法复数时使用 `Intl.PluralRules` 选择对应 key，不得拼接已翻译片段。

#### Scenario: Calendar release time follows the interface language

- **WHEN** 同一发布时间分别在中英文界面显示
- **THEN** 中文界面使用中文日期模式、英文界面使用英文日期模式，且表示的是同一个中国时区时刻

#### Scenario: Hour cycle follows device preference

- **WHEN** 设备偏好 12 小时制且界面语言为英文
- **THEN** 显示的时间使用 12 小时制与 AM/PM，而不是固定 24 小时制

#### Scenario: Timecodes stay stable

- **WHEN** 同一播放进度分别在中英文界面显示
- **THEN** `mm:ss` 时间码数值与格式保持一致，不因语言变化

#### Scenario: Counts and ranks use locale formatting

- **WHEN** 大数字、排名或集数在中英文界面显示
- **THEN** 数字分隔与文案语序来自当前 locale，整句通过参数组装而不是前缀/后缀拼字面量

### Requirement: Content and backend text boundary

上游返回的内容字段（剧名、演员名、简介、标签、上游分类名与已给出的发布时间文本）与品牌名“红果” SHALL 按返回值原样展示、不翻译。Rust 核心 MUST 保持语言中立：界面自有的派生标签（通知详情、季/集兜底标签、未命名标题与未知演员、固定分类维度/状态标签）由 TSX 依据结构化字段生成；后端错误通过稳定 code 映射为当前语言文案，原始后端 `message` MUST NOT 作为产品文案直接展示，只用于日志或诊断。

#### Scenario: Upstream content is shown as returned

- **WHEN** 英文界面展示来自上游的中文剧名、演员名、标签或简介
- **THEN** 这些内容保持上游原文，只有周围界面文案为英文

#### Scenario: Notification detail is localized from structured fields

- **WHEN** 一条追更更新通知包含 `episode` 数量并在英文界面展示
- **THEN** 详情行由 `kind` 与 `episode` 通过英文目录生成，而不是直接显示后端保存的中文 `message`

#### Scenario: Backend failure uses a stable code

- **WHEN** 账号同步或目录请求失败并带有稳定错误 code
- **THEN** 界面显示按当前语言映射的恢复提示；没有对应 code 时显示本地化的通用失败文案，不显示后端原始 message

#### Scenario: Derived fallback label is localized

- **WHEN** 上游未提供季名或剧名而界面需要兜底标签
- **THEN** 兜底标签来自当前语言目录（如英文界面显示对应英文标签），不显示后端合成的中文

### Requirement: Single catalog source with generated app copies

可维护文案源 SHALL 只存在于 `packages/app/locales/` 一处，按领域拆分且两种语言并排维护。`apps/desktop/locales/`、`apps/tv/locales/` 与 `apps/harness/locales/` MUST 由工具从该源生成并提交，不得手工编辑；校验 MUST 在生成物缺失、内容漂移或存在多余文件时失败。各 app 的 `nsh.json` MUST 提供格式化中国时区时间所需的 `timeZones` 配置。

#### Scenario: Sync regenerates all app catalogs

- **WHEN** 维护者修改 `packages/app/locales/` 下的文案并运行同步命令
- **THEN** 三个 app 目录的 `locales/` 输出一致更新，重复运行结果稳定

#### Scenario: Drift is rejected

- **WHEN** 某个 app 下的生成文案与唯一源不一致或缺少文件
- **THEN** 校验命令失败并指出差异，而不是让不同目标带着不同文案构建

#### Scenario: Clean checkout builds with committed copies

- **WHEN** 干净检出仓库后直接运行类型检查、构建或测试
- **THEN** 已提交的生成文案就位，NSH 能生成翻译类型并打包语言数据，无需先手工运行同步

### Requirement: Localization verification and layout fit

行为回归套件 SHALL 固定确定性的中文 locale；新增本地化套件 MUST 覆盖中英文下的系统跟随、设置切换、持久化、重置与日期/数字格式化。校验 MUST 包含翻译类型与 key 完整性检查，以及禁止在应用/UI 源码中新增未翻译用户可见中文的扫描测试（日志、诊断与测试夹具可按 allowlist 豁免）。英文界面在 Desktop 与 Android TV MUST 可读且可操作：不得出现文字截断后缺失可访问名称、溢出容器、焦点丢失或控件不可达；验收记录 MUST 写明宿主、locale、数据来源与未验证限制。

#### Scenario: Hardcoded user-visible Chinese fails the guard

- **WHEN** 变更在页面或共享控件中新增硬编码的中文可见文本
- **THEN** 目录校验测试失败并指出文件与行号；允许的日志/诊断调用不受影响

#### Scenario: English layout remains operable on both targets

- **WHEN** 桌面窗口与 TV 设置、导航、播放器控件在英文下渲染较长标签
- **THEN** 文本完整可读或按设计换行/省略，可访问名称保留完整文案，键盘与遥控焦点仍可达

#### Scenario: Real host acceptance covers both languages

- **WHEN** 在 Desktop 与 Android TV 真实入口以真实数据分别在中文和英文下走查关键流程
- **THEN** 界面不混用语言，切换语言后无需重启即更新且重启后保持，验收记录标注宿主、locale 与未验限制
