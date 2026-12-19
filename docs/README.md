# 文档索引

文档只保留长期有效的事实：范围、边界、契约、命令、决策和当前状态。任务先读根 [README](../README.md) 和本页，再按需加载一个专题，不通读全部文档。

| 要做的事               | 入口                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| 产品范围、页面与流程   | [PRODUCT](./PRODUCT.md)                                                                       |
| 架构、所有权与关键取舍 | [ARCHITECTURE](./ARCHITECTURE.md)                                                             |
| 工具链、CI、验收与安全 | [ENGINEERING](./ENGINEERING.md)                                                               |
| 本地运行、设备与诊断   | [开发运行手册](./development.md)                                                              |
| 视觉、组件与 TV 设计   | [DESIGN](../DESIGN.md)、[TV 设计](./design/tv-redesign.md)、[UI 包](../packages/ui/README.md) |
| 页面与数据契约         | [FEATURES](./FEATURES.md)、相关包或 crate README、OpenSpec                                    |
| 内容源与第三方插件     | [PROVIDERS](./providers.md)                                                                   |
| 当前完成度与阻塞       | [功能台账](./feature-ledger.md)                                                               |
| 发行、更新与供应链     | [RELEASE](./RELEASE.md)、发布工作流与 `tooling/`                                              |
| 需求演进               | [OpenSpec 主规范](../openspec/specs)、[活跃变更](../openspec/changes)                         |

代码、脚本和生成物优先于文档复述：版本读版本文件与 `tooling/tools.json`，命令读 `tooling/xtask`，字段和状态机读源码及 OpenSpec。

## 维护规则

1. 一个事实只写一处；其他文档链接章节、代码或 OpenSpec，不复制完整表格和实现细节。
2. 现行文档只记录职责、契约、边界、命令、决策和当前状态。run ID、测试计数、截图、日志、失败重试和逐轮读数不进入现行文档。
3. 每批开发只更新受影响的状态行；只有验收边界变化时才加一行证据摘要（日期、源码 SHA、宿主、结果、未验限制）。不新建批次文档。
4. 历史就是 Git：旧提案、审计、研究、路线图和被替代的正文直接删除，用 `git log --all -- <路径>` 或 `git show <提交>:<路径>` 恢复。原始证据放忽略的 `artifacts/` 或 GitHub Release／issue；需要长期保留的结论只给开放阻塞和架构决策写摘要。
5. 纯文档整理只检查格式、相对链接与章节、适用的 OpenSpec 校验，不重跑产品构建。
