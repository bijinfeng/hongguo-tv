# Spec Delta

## MODIFIED Requirements

### Requirement: User-visible text renders from translation catalogs

Desktop、Android TV、Android 手机与验收宿主中所有用户可见文本 SHALL 通过翻译目录取值并在渲染时求值：页面标题、标签、按钮、占位符、空/错/加载状态、确认与操作提示、toast、可访问名称与日期标签都属于此列。`packages/app/src` 与 `packages/ui/src` 中 MUST NOT 保留硬编码的用户可见文案字面量；模块级选项表必须保存翻译 key 或在渲染时求值，状态不得缓存已翻译句子。

#### Scenario: Language switch updates visible copy in place

- **WHEN** 用户在设置中从简体中文切换为英文
- **THEN** 当前页面、既有错误提示、确认弹层与可访问名称一起显示英文，不需要重新挂载或重进页面

#### Scenario: Defaults inside shared controls are localized

- **WHEN** 搜索框、筛选清除按钮或封面占位在没有调用方传入文案时渲染
- **THEN** 其占位符、可访问名称与占位文案取自当前语言目录，而不是写死中文

#### Scenario: Option tables follow the language

- **WHEN** 语言切换发生在一个含模块级选项表的页面（如设置面板列表或主题选项）
- **THEN** 这些选项的标签随语言更新，而不是停留在模块加载时的值

### Requirement: Single catalog source with generated app copies

可维护文案源 SHALL 只存在于 `packages/app/locales/` 一处，按领域拆分且两种语言并排维护。`apps/desktop/locales/`、`apps/tv/locales/`、`apps/mobile/locales/` 与 `apps/harness/locales/` MUST 由工具从该源生成并提交，不得手工编辑；校验 MUST 在生成物缺失、内容漂移或存在多余文件时失败。各 app 的 `nsh.json` MUST 提供格式化中国时区时间所需的 `timeZones` 配置。

#### Scenario: Sync regenerates all app catalogs

- **WHEN** 维护者修改 `packages/app/locales/` 下的文案并运行同步命令
- **THEN** 四个 app 目录的 `locales/` 输出一致更新，重复运行结果稳定

#### Scenario: Drift is rejected

- **WHEN** 某个 app 下的生成文案与唯一源不一致或缺少文件
- **THEN** 校验命令失败并指出差异，而不是让不同目标带着不同文案构建

#### Scenario: Clean checkout builds with committed copies

- **WHEN** 干净检出仓库后直接运行类型检查、构建或测试
- **THEN** 已提交的生成文案就位，NSH 能生成翻译类型并打包语言数据，无需先手工运行同步

### Requirement: Localization verification and layout fit

行为回归套件 SHALL 固定确定性的中文 locale；新增本地化套件 MUST 覆盖中英文下的系统跟随、设置切换、持久化、重置与日期/数字格式化。校验 MUST 包含翻译类型与 key 完整性检查，以及禁止在应用/UI 源码中新增未翻译用户可见中文的扫描测试（日志、诊断与测试夹具可按 allowlist 豁免）。英文界面在 Desktop、Android TV 与 Android 手机 MUST 可读且可操作：不得出现文字截断后缺失可访问名称、溢出容器、焦点丢失或触摸目标不可达；验收记录 MUST 写明宿主、locale、数据来源与未验证限制。

#### Scenario: Hardcoded user-visible Chinese fails the guard

- **WHEN** 变更在页面或共享控件中新增硬编码的中文可见文本
- **THEN** 目录校验测试失败并指出文件与行号；允许的日志/诊断调用不受影响

#### Scenario: English layout remains operable on both targets

- **WHEN** 桌面窗口、TV 与 Android 手机的设置、导航、播放器控件在英文下渲染较长标签
- **THEN** 文本完整可读或按设计换行/省略，可访问名称保留完整文案，键盘、遥控或触摸操作仍可达

#### Scenario: Real host acceptance covers both languages

- **WHEN** 在 Desktop、Android TV 与 Android 手机真实入口以真实数据分别在中文和英文下走查关键流程
- **THEN** 界面不混用语言，切换语言后无需重启即更新且重启后保持，验收记录标注宿主、locale 与未验限制
