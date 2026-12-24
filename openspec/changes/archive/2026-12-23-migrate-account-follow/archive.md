# Archive disposition

2026-12-23：按用户全部归档授权关闭生命周期，原任务保持 15/16，未完成 5.4 不补勾。

5.4 实际未完整验证：[功能台账](../../../../docs/feature-ledger.md#游客历史与账号)有真实 Web 追更添加、重启与取消记录，但完整 Desktop native／Android TV 的浅深、大字、长列表、返回／删除焦点、减少动态与读屏／跨设备边界没有全部证据，延后验收。

新增 account-follow 主规范。同步前根据 provider-hongguo/account/README、当前 cloud.rs endpoint 表与 2026-12-21 真实账号记录，把“固定旧 reference 协议”更新为“当前已验证协议，ACK 不等于成员变化”；旧 subscribe 协议返回成功却不改变成员，不能重新成为规范要求。身份、完整分页、在线显式意图、读回确认与 owner epoch 语义保留。

本次没有执行云读写。整体清单与验证结果见[本次归档记录](../2026-12-23-mvp-closeout.md)。
