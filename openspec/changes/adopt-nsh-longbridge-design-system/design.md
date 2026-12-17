# Design

## Context

See `proposal.md` and `specs/official-ui-foundation/spec.md`. 当前项目把基础组件实现放在 `packages/ui/src`，业务页面从 `@hongguo/ui` 包根导入；`DESIGN.md` 生成 `packages/ui/theme.json`、`theme.tv.json` 和类型 token。项目固定用户指定的正式 NSH（版本以 `.nsh-version` 为准），桌面、TV 和 harness 共用 TSX 组件，但 TV 另有遥控焦点、确认编辑、影院表面和来源恢复适配。

官方 `nsh-longbridge` 是 Rust 组件库，通过 NSH module 同时提供 TSX 和 Rust 组件，行为建立在 `nsh/base` 上。当前锁定与 NSH 0.10.0 兼容的 `abffc03`；Longbridge 没有 release tag，所以固定到经审核的具体提交。不得在应用里修改 NSH 或 Longbridge 源码绕过差异，也不能把主分支宣称为稳定发行。

图标包使用官方 `nsh-icon`／`nsh-icon-lucide` 0.2.3 发布版，三端声明精确版本、锁定 crates.io checksum；不保留本地 fork。Lucide 内容仍为 1.43.0，生产直接使用 `nsh-icon` 的 `Icon` 与 `nsh-icon-lucide` 常量，不保留本地图标包装。版本和验证证据见 `compatibility.md`。

## Goals / Non-Goals

**Goals:**

- 让官方 token、尺寸、variant、状态、焦点、动效、弹层和无障碍规则成为基础 UI 的唯一规范。
- 让 `@hongguo/ui` 直接转出官方基础 API，删除本地重复实现，只保留官方缺失能力与业务组合。
- 将官方主题模型映射到现有生成链，并保留品牌、中文、TV 遥控和影院等确有产品差量。
- 以 Desktop、Web/harness、Android TV 三类真实入口重新验证基础控件和页面排版。
- 迁移过程中保持业务状态、数据身份、导航、媒体和持久化 owner 不变。

**Non-Goals:**

- 不改变请求协议、Rust DTO、存储、媒体会话或账号状态机；页面排版须按官方风格重新布局。
- 不把官方 gallery、网站或样例数据作为红果产品入口。
- 不为 TV 建立一套独立基础组件或独立官方规范；TV 只能通过官方主题值和红果产品组合表达差异。
- 不修改上游源码绕过兼容错误；依赖构建通过不等于产品发行验收通过。

## Decisions

### 1. 先做兼容性门槛，再接入生产

在任何生产组件迁移前，建立最小官方库 spike：锁定官方仓库 commit、生成 TSX 类型、编译 Button/Input/Dialog/Select 四个代表组件，并在桌面与 harness 运行行为测试。兼容矩阵必须同时记录 `.nsh-version`、官方库 commit、NSH crate 版本和 generated types。

使用 `.nsh-version` 固定的正式 NSH，以官方发布元数据记录完整 SHA，并核对生成宿主的依赖来源。官方组件库锁定兼容提交；图标包使用官方 0.2.3 发布版。若后续升级仍缺所需 API，则记录阻塞，不删除官方状态或修改 NSH／Longbridge 源码来绕过。

### 2. 官方库作为基础行为和外观 owner，红果包作为适配 owner

依赖关系保持：

```text
nsh-longbridge --> nsh/base behavior
       |
       v
packages/ui adapter --> packages/app combinations --> apps/* hosts
```

`packages/ui` 只保留官方没有的组件和官方组件的业务封装；官方已有基础组件不得保留同名适配器或二次包装，也不得从 `packages/ui` 二次导出。产品代码与测试直接从 `nsh-longbridge` 导入基础组件，使用官方 props 和子组件。只有业务组合映射业务值、中文文案、testID 和来源身份。不得重写官方已有的绘制、尺寸、variant、交互、状态、焦点或动效；公共 API 不再维持旧视觉别名。官方组件不反向依赖 `packages/app`、网络、存储或媒体。

官方组件的样式和行为原样使用。红果组合只通过官方公开 API 提供业务数据与动作，不用 class/style、ThemeScope 或事件拦截恢复旧外观或旧行为；只有官方没有的 TV/影院/影视组合才补充实现。页面须随官方风格重新布局。

### 3. 主题采用官方三层 token，红果只增加语义差量

设计源保留 `DESIGN.md`。官方基础值由锁定依赖的 Rust registry／resolver 输出为 NSH 可读数值和色值，不在 TS 中复制派生公式；DESIGN 只记录采用关系与缺失语义：

- 官方 seed：`radius`、`spacing`、`font-size`、`control-height`、`control-height-touch`、`duration`、字体；
- 官方 semantic：`background`、`foreground`、`card`、`popover`、`primary`、`secondary`、`muted`、`accent`、`destructive`、`border`、`input`、`ring` 及官方派生色；
- 红果补充：品牌身份色、`cinema-*`、中文状态词、内容/影院所需且官方未定义的产品语义；品牌不覆盖官方 primary 等已有角色。

不保留另一套基础控件表。桌面沿用官方默认；TV 通过 `theme.tv.json` 覆盖官方 `control-height-*`／`button-height-*`／`icon-size-*` 的取值来表达已确认的 32／36／40 与 16／18／20 契约，官方 `xs/sm/md/lg`、pointer/touch 派生关系和组件 API 仍是唯一机制。TV 内容角色通过 `red-typography-tv` 覆盖字号；页面布局只消费官方 token 或红果组合 token，不在页面写控件内距、字号和圆角。

### 4. 迁移顺序按基础风险分层

按风险优先处理以下层次，存在实际依赖的工作按顺序推进：

1. 主题生成和兼容性 spike；
2. Button、Input、Field、Checkbox、Switch、Slider、Tabs、Select；
3. Dialog、AlertDialog、Popover、Menu、Toast、Pagination、Progress、Skeleton、Avatar、Card；
4. SearchField、SettingsRow、ActionRow、NavigationItem 等红果组合；
5. PosterCard、RankingCard、SeasonChoice、DateChoice 和影院家族；
6. Desktop/Web 页面排版；
7. TV 页面、遥控、IME、影院和真实流程。

每组完成对应实现、主题生成检查与 check/build，行为失败独立记录到兼容性门槛。官方焦点、Select 或外部真实数据的阻塞只阻止其依赖任务和最终归档，不阻止其他页面、组合、构建与验证继续推进；不得为提高完成率跳过失败或降低原验收要求。页面迁移不允许把旧尺寸表作为临时兼容规范继续扩散。

### 5. TV 和影院通过组合层补充

TV 继续使用官方基础组件，但 `CardControls`、`RemoteFocusScope`、`RemoteKeyboard`、来源恢复和 Android 宿主桥接保留在红果层。它们只管理方向键、确认、返回、焦点和输入边界，不改变官方基础组件的 selected/disabled/loading/focus 语义。TV 的 10-foot 字号与控件契约落在 `red-typography-tv`／`red-tv`，经官方主题生成 `theme.tv.json`；不覆盖官方颜色或状态角色，也不新建基础组件。

影院控件继续保留 `CinemaButton`、`CinemaSlider`、`CinemaSelect`、`CinemaStage` 等产品组合。影院颜色、播放状态、缓冲和媒体身份由产品语义 owner 提供；内部基础操作仍通过官方 token、状态优先级和无障碍规则呈现。

### 6. 稳定性、许可和回滚

上游依赖必须锁定可复现 commit/version，并在各端 lock 文件和第三方声明中记录 Apache-2.0。官方库 Git 提交必须可追溯；官方图标包的 Apache-2.0 与 ISC AND MIT 许可证及来源必须保留。未发布组件库的构建通过不等于正式发行验收。升级时先运行官方 API/组件测试，再运行本项目三端门禁。

迁移按可回滚边界提交：主题生成、每组适配器、业务组合和页面各自独立。若某组无法通过真实宿主，回滚该组适配器，不回退已确认的业务 owner 或另造旧规范分支。

## Risks / Trade-offs

- **官方 main 领先已发布 NSH API** → 固定已核对的兼容提交，每次升级重新通过门槛；图标包也固定已支持 0.8 的官方版本。
- **官方尺寸改变页面换行和密度** → 先迁移业务组合与 Desktop/Web，再逐页按官方尺寸重排；TV 以真实逻辑 points、字号和遥控矩阵复验。
- **现有红果 API 与官方 API 不同** → 包根直接转出官方 API，只有业务组合映射业务值与事件；不保留兼容旧基础属性的二次 API；页面按官方 API 组合。
- **TV 焦点和官方 focus-visible 产生双重轮廓** → 保留单一焦点 owner 的现有契约，在每组适配器验收 native modal、遥控和 Android 触摸读屏。
- **主题生成同时承载官方和产品 token** → 生成器对官方键做严格白名单，对红果补充键做独立命名和回归；禁止手改生成 JSON。
- **上游未发布 API 演进** → 锁定 commit，建立升级检查清单，任何上游升级都重新跑 API、类型、三端 check/build 和真实宿主。

## Migration Plan

1. 记录当前工作区 dirty 文件、活跃 OpenSpec 和现有 UI 覆盖矩阵，建立迁移基线。
2. 完成官方库/NSH 版本兼容性 spike；若指定正式版的某项 API 或行为不兼容，记录独立阻塞，保留相关任务未完成，继续无依赖的实现与验收。
3. 接入官方库和 lock 文件，补第三方许可证记录，建立最小官方主题和生成器映射。
4. 删除重复基础控件，从 `@hongguo/ui` 直接转出官方 API 并迁移调用处；每组完成测试和 check/build。
5. 迁移红果组合，删除被官方规范取代的本地尺寸、状态和绘制重复代码。
6. 按 Desktop/Web、TV、影院顺序迁移页面与宿主；完成浅深主题、系统字号、键盘/遥控、IME、减少动态和弹层焦点验收。
7. 更新 `DESIGN.md`、UI 包文档、覆盖矩阵和功能台账；只记录真实宿主和真实流程证据。
8. 失败回滚按组进行；不得恢复已经明确废弃的第二套设计规范。

## Open Questions

- 官方 `Sheet` 的深度是否已经完整覆盖 Android TV 承载，需要在弹层组的真实宿主观察中确认；这不改变官方 token 作为唯一基础规范的决定。

## 日常 UI 工具收敛

按用户确认，日常只有 `ui:preview` 和 `ui:test`，渲染统一走现有 NSH Web 验收宿主，覆盖桌面与 TV 产品布局、浅深主题和自有业务组合。预览不新增 Web 产品或平行 HTML/CSS 实现。删除独立 SVG 哈希资源链、组件板三端 check 与 native 预览命令；普通 check／build 与依赖锁／许可证检查沿用根工程门禁。

日常 Gallery 只承载红果业务组合和生产页面接线，不展示、不测试官方基础组件本身；业务组合面沿用 `BusinessGallery`，不再保留 `ComponentGallery` 之类的官方基础组件板、基础组件截图或基础组件测试入口。官方基础组件的通用行为只在依赖升级兼容 probe 中验证，不作为本仓日常 Gallery 的验收对象。

官方基础组件通用断言不作为本仓日常回归；最小官方兼容 probe 留作依赖升级证据。自有受控值、来源、异步确认与失败恢复仍需测试；已有官方问题不会因清理测试而变成已修复。原生遥控、IME、弹层与媒体保持按实际改动定向验收。

`ui:preview` 和 `ui:test` 都自动启动真实 Rust API；预览绑定精确浏览器 Origin，测试宿主使用仅限 loopback 的 Origin 以适配随机端口。产品页共享同一份 TSX 并读取真实上游，只有失败、极值、竞态等边界用例显式注入网络桩，业务样例仍是合成状态。`ui:test` 使用独立 `.local/data/ui-test` 并在启动前清空。原生启动统一为 `dev --target desktop|tv`，只使用真实包内 Rust 或真实 loopback API；`--data`、`dev:web*`、平台别名和 `dev:fixture:*` 已移除，保留单独 API 调试。真实 API 意外退出必须让预览失败并清理宿主，不回退合成数据；不同端口隔离生成项目。
