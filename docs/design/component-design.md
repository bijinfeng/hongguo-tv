# 基础组件设计交接

当前视觉、交互与状态契约以[DESIGN](../../DESIGN.md)为准；实际公共API以[UI包用法](../../packages/ui/README.md)及生成NSH类型为准。此页只维护设计板入口和必要组合交接，不复制颜色、控件状态及逐轮实施记录。

## 打开页面与业务组合

日常预览和渲染测试统一使用现有 NSH Web 宿主，显示生产 TSX；不维护第二份浏览器实现。

| 要做的事     | 命令                                             | 范围                                 |
| ------------ | ------------------------------------------------ | ------------------------------------ |
| 交互预览     | `pnpm ui:preview`                                | 页面／业务组合、桌面／TV、浅深切换   |
| UI 回归      | `pnpm ui:test`                                   | 两端自有组合交互与生产页面浅深截图   |
| 单端 UI 回归 | `pnpm ui:test --target desktop` 或 `--target tv` | 选择产品布局，渲染宿主仍为 Web       |
| 产品实际流程 | `pnpm dev --target desktop\|tv`                  | 真实 core 与平台能力，按影响定向验收 |

业务组合按搜索与内容、日期、选季、榜单、雷达和影院组织。官方基础控件与图标不再重复制作通用门禁；类型与编译归根 `check`／`build`。输出与限制见 [ENGINEERING](../ENGINEERING.md#2-typescriptnsh-与-node) 和 [VALIDATION](../VALIDATION.md)。

## 组件与页面各管什么

一份受控值／事件／状态契约，一个 package；桌面／TV 只在尺度、输入和宿主承载边界适配。控件尺寸、边界、焦点与状态只维护在 [DESIGN](../../DESIGN.md)，实际变体与用法见 [UI 包](../../packages/ui/README.md)。TV 使用独立主题，不从任何历史像素值推断当前原生尺寸。

页面只排布局：它决定「哪几屏、什么次序、一块内容占多少视觉重量」，不决定控件的颜色、圆角、焦点描边或高度。页面要一个新尺寸，改的是主题 token 与 [DESIGN 的控件档位](../../DESIGN.md)，不是在页面里写一个更合适的数。

## 从设计到 NSH

`nsh/base` 承接语义与基础交互，UI 层承接有限样式／输入适配，app 拥有请求、媒体、导航和持久化意图。禁止用绝对定位 View 重造通用弹层。

NSH 版本以 `.nsh-version` 为准，底层 API 以各端 `.nsh/types/` 为准。项目控件包装契约见 UI 包，不能直接传给 base；保留现有 SelectFocus 与来源移除交接，不为视觉一致删掉已验证适配。

新增组件前查[当前覆盖](./component-implementation.md)和[候选准入](./component-roadmap.md)，先确认真实用途／状态／焦点路径及 NSH 承接。NSH 只使用公共 UI，不能为未确认业务补造协议或成功状态。

## 验证与追溯

浏览器渲染／交互、NSH check 和 build、真实宿主、Android TV 遥控／IME、系统大字／读屏及真实媒体分别验收：前者不等于后者。token 拥有的尺寸由 [layout-contract 测试](../../packages/app/test/layout-contract.tsx)在真实应用上断言，构图与绘制仍靠宿主观察。924×873 评审视口暴露的搜索双边框／58 对 60 高度问题是历史修复依据，不是新的窄窗产品规格。

已实现家族、设计还原与剩余限制统一见[覆盖矩阵](./component-implementation.md)；原始组合、用户反馈及历次设计观察保存在[历史交接](../history/2026-11-15/design/component-design.md)。后续不在本页追加运行计数和日期日志。
