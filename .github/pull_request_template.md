> 合并策略：默认使用 Squash merge；合并后删除短期功能分支。后续工作从最新 `master` 新建分支。

> 协作策略：多人并行时将 PR 加入 merge queue；队列不可用时，确认 base 已是最新且 required checks 对当前 head 通过后再合并。

## 问题与目标

- 关联 Issue / OpenSpec：
- 要解决的问题：
- 用户可观察结果：

## 变更与影响

- 主要变更：
- 影响端：Desktop / TV / Harness / Rust / CI
- 状态、协议或数据所有者：
- 实现边界与明确不包含：

## Review Guide

- 建议优先查看的文件或路径：
- 关键设计取舍：

## 验证证据

- [ ] `cargo xtask verify`（批次／发布门禁）
- [ ] 本地定向检查：`cargo xtask verify --quick --target <...>` + 相关行为测试（不替代完整门禁）
- [ ] 涉及依赖时运行 `cargo xtask security`
- [ ] 更新契约时运行 `cargo xtask codegen --check`
- [ ] UI/TV 变化已完成真实宿主、键盘/遥控器验证并附截图或 artifact
- [ ] 已检查加载、空态、错误、取消、返回和恢复路径

实际结果：

- 命令与结果：
- 截图或 artifact：

## 风险与回滚

- 已知风险：
- 迁移或兼容性影响：
- 回滚方式：

## 未验证项

- 平台、真实账号、设备、安装、更新或其他尚未覆盖的边界：
