# Archive disposition

2026-12-23：按用户全部归档授权关闭生命周期；首轮归档为 16/19，本轮复核移除 1 项被替代的重复任务后为 16/18，剩余 2 项未完成，没有把取消补记为完成；归档不宣称窗口真机验收完成。

- 4.4 实际未完整验证：既有 macOS 观察不能覆盖完整控件垂直居中、Windows caption hit area／Snap hover 与平台双击矩阵，仍按[功能台账](../../../../docs/feature-ledger.md#桌面-native)保留边界。
- 5.4 已移出可执行清单：当前 TitleBar 的平台分支与主规范已固定 macOS／Windows 原生控件路径，剩余验收与 4.4 完全重复，由 4.4 单独跟踪；不是完成一次新的真机验收。
- 6.2 部分已被取代、部分延后：原任务 2026-12-17 与 2026-12-22 追加记录及当前 DesktopShell／TitleBar 源码确认，Linux 已采用官方 `controls: 'app'`、保留 GTK frame、不再自绘八条 resize handles；随后为无明显系统阴影的桌面恢复 1 point 非交互轮廓。旧“无边框＋自绘缩放边”及“删除 1 point 轮廓”的方案不再是有效目标。GTK CSD 阴影／圆角与真实指针缩放仍未完整验证。

同步前据此校正 delta 的 Purpose、Linux 控件、系统缩放与可见边界条款，再生成 desktop-window-chrome 主规范；不把旧设计重新写回当前规范。旧 proposal／design／tasks 留作历史，最终行为以同步后的主规范为准。

6.2 本轮只保留当前实现的真实指针缩放与宿主表现验收，移除已完成的等待 API／迁回 frame／删除自绘 handles 及已被后续设计取消的删除 1 point 边界动作。逐项原文、源码与测试位置见[复核报告](../2026-12-23-task-review.md)。本次未运行原生窗口，整体清单与验证结果见[本次归档记录](../2026-12-23-mvp-closeout.md)。
