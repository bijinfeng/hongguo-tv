---
version: alpha
name: 红果 NSH
description: 使用官方 NSH Longbridge 设计规范，只补充影视内容、影院与遥控交互。
---

# Design System: 红果 NSH

## Overview

基础视觉与交互完全采用锁定版本的官方 `nsh-longbridge` 默认规范。颜色、控件尺寸、圆角、字号、边框、状态、焦点、弹层、动效及无障碍由官方库拥有。红果不维护另一套 Desktop／TV 基础规范，也不以品牌或远距离观看为由覆盖已有官方角色。

产品端为桌面与 Android TV，`apps/harness` 只是验收宿主。业务状态、真实数据、导航、持久化、媒体与来源恢复归 app；`packages/ui` 适配官方 API，并只补充官方没有的影视内容组合、影院和遥控能力。基础组件仍共用 `@hongguo/ui` 包根。

### 来源与维护

| 内容                       | 唯一来源                                                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 官方规范、默认值与派生关系 | 锁定 Longbridge 提交中的 `docs/tokens.md`、`docs/components/`、`themes/default.json` 和 Rust 实现                           |
| 本仓采用版本               | 各端 `nsh.lock` 与本文件 `official` 块；生成器校验三端一致和主题摘要                                                        |
| 红果缺失语义               | 本文件 `red-product`、`red-typography` 块；禁止覆盖官方已有键                                                               |
| 运行时主题与内容字级       | `pnpm design:codegen` 生成 `packages/ui/theme.json`、`theme.tv.json`、`src/tokens.generated.ts`                             |
| 产品范围与能力             | [PRODUCT](./docs/PRODUCT.md)、[功能台账](./docs/feature-ledger.md)                                                          |
| 实际 API 与已验范围        | [UI 包](./packages/ui/README.md)、[组件覆盖](./docs/design/component-implementation.md)、[VALIDATION](./docs/VALIDATION.md) |

官方主题来自已安装的锁定依赖，由官方 Rust registry／resolver 解析后输出为 NSH 0.8 可读取的数值与色值；不复制公式或手工默认值。首次运行先 `pnpm setup:workspace`；缺依赖、提交不一致或摘要变化必须失败。升级先核对官方变更，再更新 lock 与本节摘要，禁止仅改摘要掩盖本地修改。

```yaml
official:
  commit: b159552b5532b9b9a870dc76c20e6e9ce1d46c45
  theme-sha256: 8fb1b1b4bfba1c20548ca829d85370c5cdc127d621d8de74ada27c44e2e0a118
```

### 没有第二份渲染

视觉真相只有本文件的采用契约与产品代码。官方主题原值由锁定依赖提供；本文件不再复制它的全部 token。不得建立并行 HTML/CSS 稿。真实入口为 `pnpm ui:preview`、`pnpm ui:test` 与 `pnpm dev --target desktop|tv`。

### 改界面的做法

1. 读本契约、锁定官方组件规格、生成类型和相关页面源码。先确认状态 owner 与输入路径。
2. 官方已有的基础事实交还官方组件；产品缺失语义只补到本文件的红果块。页面不覆盖基础组件的颜色、尺寸、内距、圆角或状态。
3. 先在同源 harness／组件板观察，再在真实 macOS／固定 API34 AVD 宿主验收。TV harness 同时使用 `target="tv"` 和生成主题，交互端型不从 size 推断。
4. 改规范后运行 `pnpm design:codegen`、`pnpm design:codegen --check`、相关测试和三端 check／build。布局断言从当前 token 或组件度量取期望值。
5. 浅深主题、系统字号、键盘／遥控、中文输入、焦点恢复和减少动态分别留证。headless 通过不等于真实宿主或真实数据流程通过。

### 不这么做会怎样

复制官方 token 会形成第二个默认值；只改某个控件会让同 size 的输入与按钮错位；把已挂载误当成当前可见会漏掉滚动回归。修复应回到官方组件、共享适配器或布局 owner，不在页面补偏移。

### 真实能力边界

基础库不生成业务成功、身份、日期、媒体资格或保存结果。真实接口成功也不代替实际流程验收；范围和未验项分别见 PRODUCT、功能台账及 VALIDATION。

## Colors

直接采用官方默认的浅／深语义角色及全部组件派生色：`primary`、`secondary`、`muted`、`accent`、`destructive`、`border`、`input`、`ring`、`sidebar-*`、状态前景和浮层角色。不再使用桌面橙色／TV 白环等独立基础配色。品牌色只用于身份标识，不覆盖官方 primary 或 selected。

### 两端共用官方主题

`theme.json` 与 `theme.tv.json` 的基础键、值与派生关系完全相同。指针／触控密度由官方组件依据宿主输入模型选择；遥控焦点与确认编辑由产品组合提供，不增加另一套基础色值。

### 角色

正常、hover、active、focus、invalid、disabled 使用官方命名和优先级。checked／open 属于形态而非独立状态后缀。填色、前景、边界按官方配对，不把内容分隔线、输入边界和焦点互换。

### 页面里不写裸色

页面、渐变、透明遮罩和阴影都使用语义角色。图片内容本身不属于界面色板。影院是官方未提供的媒体语境，以下颜色只能供影院组合与品牌身份使用；`skeleton-surface` 是内容加载承载面的缺失角色，指向官方 muted。

```yaml
red-product:
  colors:
    brand:
      light: '#fa7705'
      dark: '#fa7705'
    brand-foreground:
      light: '#111111'
      dark: '#111111'
    skeleton-surface:
      light: 'var(--muted)'
      dark: 'var(--muted)'
    cinema:
      light: '#000000'
      dark: '#000000'
    cinema-foreground:
      light: '#f7f7f7'
      dark: '#f7f7f7'
    cinema-muted:
      light: '#9a9a9a'
      dark: '#9a9a9a'
    cinema-control:
      light: '#212323'
      dark: '#212323'
    cinema-active:
      light: '#3a3c3c'
      dark: '#3a3c3c'
    cinema-focus:
      light: '#ffffff'
      dark: '#ffffff'
    cinema-transparent:
      light: '#00000000'
      dark: '#00000000'
  spacing:
    none: 0
    xxs: 1
    xs: 2
    sm: 3
    md: 4
    lg: 6
    xl: 8
    2xl: 10
    3xl: 12
```

## Typography

官方控件使用 `font-size-xs/sm/md/lg` 与官方 line-height 配对；默认控件文字为 12／13／14／14，图标为 12／14／16／16。正文遵循官方 Tailwind 字级（12／14／16／18）；系统 UI 字体，不另引入字体发行依赖。

### 字号只有一个入口

控件的字体、图标与尺寸交给官方组件，产品内容用 `UiText role`。以下角色只补充影视内容层级，桌面与 TV 共用；body／meta／caption／numeric 直接引用官方 token。标题和长剧名允许换行，系统字号增长时容器随内容增长。

```yaml
red-typography:
  display:
    font-size: 32px
    font-weight: 500
    line-height: 1.2
    letter-spacing: -0.01
  page:
    font-size: 24px
    font-weight: 600
    line-height: 1.3333333333333333
  section:
    font-size: 20px
    font-weight: 600
    line-height: 1.4
  title:
    font-size: 'var(--text-lg)'
    font-weight: 600
    line-height: 1.5555555555555556
  content-title:
    font-size: 'var(--text-lg)'
    font-weight: 600
    line-height: 1.5555555555555556
  body:
    font-size: 'var(--text-base)'
    font-weight: 400
    line-height: 1.5
  meta:
    font-size: 'var(--text-sm)'
    font-weight: 400
    line-height: 1.4285714285714286
  caption:
    font-size: 'var(--text-xs)'
    font-weight: 400
    line-height: 1.3333333333333333
  numeric:
    font-size: 'var(--text-sm)'
    font-weight: 400
    line-height: 1.4285714285714286
    font-feature: '"tnum" 1'
```

## Layout

### 页面与密度

桌面验收 1180×780、1440×1000；TV 以 960×540 逻辑 points、实际安全区和 100／130／200% 字号观察，不放大整张画布。布局接受官方尺寸带来的重排，不追认旧标题栏、侧栏、设置行或选集尺寸。

### 间距

官方 `spacing=4` 是唯一间距单位。红果 `space(name)` 只是上方 spacing 倍数的内容关系别名，不覆盖 Button、Input 或其他官方组件的内距。

### 间距档位是唯一刻度

页面排列使用 `space(name)`，官方控件内部直接采用官方组件 token。产品自己的封面比例、榜位 lane、播放器取景、安全区和滚动锚点由共享组合拥有，不扩散为基础控件几何。

### 端型边界

app 装配 desktop／tv 和宿主输入策略；基础组件不从 size 推断 TV。桌面键鼠、TV DPAD 与确认编辑保留相同受控值和事件意图，遥控适配不接管业务状态。

## Elevation & Depth

基础浮层采用官方 surface、overlay、shadow token 和投影档位，不维护旧双层固定黑色投影。内容页优先用留白和分隔，不给普通区域反复套卡片。

## Shapes

官方 radius seed 为 10，派生 xs／sm／md／lg／xl；基础控件读取自己的官方 radius token。头像、滑杆拇指等有意圆形遵循官方组件规则。

### 圆角同样只有档位

`radius(name)` 映射官方半径；不得再建 TV 的 2／6／6／6 覆盖或为页面单独给 Button 圆角。

## Motion & Micro-interaction

基础组件的状态、选中、按压和浮层动效完全由官方实现，读取 `duration`、`duration-fast`、`duration-slow`，并遵循减少动态设置。红果组合只为官方没有的影视与遥控状态补动效。

| 状态变化                                           | Owner／工具                                | 减少动态                           |
| -------------------------------------------------- | ------------------------------------------ | ---------------------------------- |
| hover／press、disabled／loading、checked／selected | 官方基础组件与 token；适配器不叠第二层反馈 | 官方即时状态，取消无必要缩放／过渡 |
| 菜单／选择器／对话框开关                           | 官方弹层、来源焦点与关闭原因               | 保留遮罩、焦点和层级，取消位移     |
| 列表到达／骨架交接、页面进入／返回                 | app 既有列表／导航 owner，使用官方时长     | 即时交换，保留锚点与来源           |
| 播放／暂停、缓冲／待确认、影院控制层显隐           | 媒体与 Cinema 组合，状态由真实会话提供     | 取消位移和装饰循环，状态仍可辨认   |
| 方向键移动与确认编辑                               | RemoteFocusScope／RemoteKeyboard，焦点独立 | 即时可见焦点，不自动提交值         |

页面专项清单继续见 [详情](./docs/features/detail-discovery.md#动效清单)、[历史管理](./docs/features/guest-history-management.md#动效清单)、[追更](./docs/features/following.md#动效与交互清单)及[预约](./docs/features/reservations.md#动效与交互清单)。每项需在运行宿主验证，文档不代表动效已验。

## Voice & Content Strategy

目的地用对象名，操作用结果动词，状态用简短事实。布局已说明的上下文不再重复；只有影响决策的范围、后果、前提或恢复方法需要额外说明。文案不展示组件、传输或存储实现细节。

| 对象／数据         | 表达规则                                                                                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 观看               | “播放”开始观看，“继续观看”使用已保存进度，“重播”从头播放；不把进入详情写成直接播放                                                                             |
| 记录               | 区分“观看记录”与“搜索记录”；“移除”影响单项，“清空”说明当前作用域，不能将本机操作写成清空云端                                                                   |
| 收藏／追更／预约   | 分别对应保存剧目、后续更新、待上线提醒；只在实际支持并确认成功时显示对应结果，不互作同义词                                                                     |
| 输入错误／请求失败 | 前者说明如何修改；后者说明未完成的操作与真实恢复动作。应用按错误类别生成文案，原始 Error、HTTP 状态和堆栈留给诊断，不直接拼入界面                              |
| 时间／集数         | 可见播放位置统一 `mm:ss`，达到一小时用 `h:mm:ss`；读屏可用“12 分 36 秒”等自然表达，含义与可见值一致。集数用“第 N 集”，数量用“N 集”；本集完成表达为“本集已看完” |
| 未知／空／零       | 未知不当成 0、首集或失败；零是已知数值，空是已确认无内容。未知时长不显示伪造比例；确无必要的元信息直接省略                                                     |
| 日期／统计／单位   | 日期只消费真实来源，跨日文案依据同一明确时区；计数使用同一精度与单位。观看累计不从历史条数推算，比例不冒充绝对量                                               |

格式与错误映射由 app 的共享格式化／业务边界负责，UI 只渲染值与状态；不为单个页面复制转换函数，也不为未支持能力新增状态。首页、历史与播放器共用 `packages/app/src/format.ts`；目录、记录与账号等请求错误共用 `error-messages.ts`，保留原始诊断，取消不显示失败。

## Components

共享依赖方向为官方 Longbridge → `packages/ui` 适配 → `packages/app` 组合 → apps 宿主。app 不直接导入官方基础控件，UI 不反向导入业务／网络／存储。组件只运行一次，受控 props 在绑定读取。

### 组件架构与尺寸契约

官方唯一尺寸为 `xs`／`sm`／`md`／`lg`。指针高度 24／28／32／36，触控高度 32／36／40／48；触控最小命中目标由官方 hit slop 补足，不把视觉高度强制改成命中高度。控件的内距、图标、字号、圆角与高度协调变化；输入的触控文字遵循官方 input 规格。

`controlMetrics(size)` 供红果组合度量，读取官方 `control-height-*`／`control-height-touch-*`、`font-size-*`、`button-padding-x-*`、`icon-size-*` 和 `button-radius`，不得重新输出 `control-sm/md/lg-*` 表。TV 确认输入、行焦点、返回、来源恢复都是显式行为 props。

### 标签列表

Button、Input、Field、Checkbox、Switch、Slider、Tabs、RadioGroup、Select、Dialog、AlertDialog、Popover、DropdownMenu、Tooltip、Toaster、Pagination、Progress、Skeleton、Avatar、Badge、Card、Separator 等官方已有组件从包根直接转出；删除重复文件与同名包装，调用方使用官方 API。Sheet 尚未由锁定版本导出，侧板只补缺失能力。

影视缺失组合为 Cover、PosterCard、ContinueCard、RankingCard、SeasonChoice、DateChoice、RadarTable、SettingsRow、ActionRow、导航和 Cinema 家族；它们消费官方 token 与基础控件。公开 props、受控值、媒体身份、取消和焦点恢复以 UI 包和功能契约为准。

### 动作层级与状态组合

使用官方 default／secondary／outline／ghost／destructive／link 等对应 variant。disabled／loading 阻止不适用的激活，selected／expanded／invalid／read-only 保持各自含义。焦点独立于选择，不根据颜色推断业务成功。

### 默认边框控件规范

采用官方边界、焦点环、opacity 和 surface 配对，不再给所有控件补统一自研 input 边框。不得用包装层移除角色或制造第二个可聚焦目标。

### 内容图片

Cover 的真实来源、失败占位、裁切与可访问名称由影视组合拥有；缺图不生成虚假海报。封面不拦截所属卡片的操作。播放器保持竖片取景、同源环境补边与真实媒体身份。

### 输入、导航与弹层

受控值归调用方，onChange／onCommit／onCancel 保留现有意图。打开弹层移入焦点，关闭后交还仍有效来源；来源消失按既有恢复逻辑选取有效目标。TV 的确认进入编辑、DPAD、Back、中文 IME 和原生窗口焦点仍需真实宿主回归。

### 无障碍语义与状态验收

保留官方角色、名称、值、invalid／disabled／expanded／busy 和焦点恢复。图标动作必须具名，错误关联字段，状态不只靠颜色。键盘、遥控、读屏、长文本、大字号与减少动态分别验；不把 headless 结果当读屏或设备证据。

### 加载与占位

使用官方 Skeleton／Spinner／Progress；未知、空、失败、待确认与已完成不互相替代。旧内容刷新失败仍保留 stale 与明确恢复动作，组件不自行生成请求成功。

### 统一图标

固定 Lucide 1.43.0，直接使用官方 `nsh-icon` 0.2.3 的 `Icon` 与 `nsh-icon-lucide` 0.2.3 的图标常量，不保留本地图标包装或名称映射。颜色使用语义 text class 或继承所属控件；需要指定尺寸时读取官方 `icon-size-*` token。Longbridge 控件自带的 `icon` 属性只接受其内置 `IconName`，完整 Lucide 常量作为 `nsh-icon` 的 `Icon` 子内容传入。来源以官方包和依赖锁为准，不复制 SVG 或维护逐图哈希清单。禁止手写／手改 SVG path、混入其他图标库或用字符／emoji 替代；品牌标识与原生控件自带图标除外。

## Do's and Don'ts

- 采用官方已有的 token、组件、尺寸、状态与动效；红果只补缺失语义。
- 先修改共享 owner，再检查 Desktop、TV、harness 与组件板的真实调用。
- 不改变业务、数据、媒体、持久化或来源恢复来迎合视觉稿。
- 不以官方库接入、任务勾选或 headless 通过代替完整迁移与真实宿主验收。
