# Proposal

## Why

红果当前的 `@hongguo/ui` 同时维护一套自定义 token、尺寸、状态和基础组件外观，已经与官方 `nsh-longbridge` 组件库形成重复规范。用户体验、跨端一致性和后续 AI/开发维护都需要收敛到官方设计规范，再只补充官方没有的红果能力。

## What Changes

- **BREAKING**：以 `nsh-longbridge` 的 token、尺寸、variant、状态、焦点、动效和无障碍规则作为基础组件设计真相。
- **BREAKING**：移除当前自定义的 `sm/md/lg` 几何表、独立 `control-*` 尺寸体系和页面级基础控件尺寸覆盖，采用官方 `xs/sm/md/lg` 及其 seed/component token 派生规则。
- **BREAKING**：所有基础组件使用官方实现；`@hongguo/ui` 删除官方已有的重复基础组件和同名薄包装，包根直接转出官方 API，只保留官方缺失组件和业务组合，不修改官方组件的行为与样式。
- **BREAKING**：重写 `DESIGN.md`、主题生成链和 UI 包文档，使它们引用官方规范并只记录红果差量。
- 引入并锁定兼容的 `nsh-longbridge` 提交，使用用户指定的正式 NSH（版本以 `.nsh-version` 为准）；图标包使用已支持 NSH 0.8 的官方 0.2.3 发布版。
- 保留官方库没有的产品扩展：品牌语义色、中文标签、TV 遥控焦点、影院控件、影视内容卡片、榜单/选季/日期组合和业务状态。
- 按官方风格重新调整整个页面，包括标题栏、侧栏、设置、搜索、详情、选集与播放器；通过真实 Desktop、harness、TV 宿主重新验收。
- 增加官方库 Apache-2.0 许可和依赖锁定的交付记录。
- 日常 UI 预览和渲染测试统一为 Web `ui:preview`／`ui:test`，仅测试自有组合与页面接线；删除重复图标资源与基础组件测试命令，原生能力按影响定向验收。

## Capabilities

### New Capabilities

- `official-ui-foundation`: 规定共享基础组件必须遵循官方 `nsh-longbridge` 的 token、尺寸、状态、焦点、动效、无障碍和主题扩展契约，并定义红果允许补充的产品差量。

### Modified Capabilities

无。既有页面能力的业务、数据、导航和状态语义保持不变；其基础控件实现通过新的共享基础规范承接。

## Impact

涉及 `packages/ui` 全部基础控件与公共 API、`packages/ui/theme*.json`、`DESIGN.md`、设计 token 生成器、各端 `nsh.json`/锁文件、`apps/*/native/Cargo.toml`、UI/页面测试、真实宿主验收和第三方许可证记录。迁移不新增业务协议、DTO、存储或网络能力，不重新引入 Go 或 vendored 上游源码。
