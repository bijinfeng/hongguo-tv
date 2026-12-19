# 原生核心会话

C 批基础切片。Desktop／TV 生产入口默认已装配原生会话；Web 和显式外部 API 预览仍使用 HTTP。这个 crate 提供可复用原生装配，不是独立安装包验收结果。

各端薄 native crate 调用 `hongguo_native_bridge::register(registry)`，在自己的 NSH native specifier 下导出 `NativeCore`、`NativeSession`、`NativeCall`。声明由锁定 NSH 生成，不手写或提交 `.nsh/types`。

`NativeCore.open()` 在 NSH engine task 读取公开 `data_dir()`，然后使用同一宿主 Tokio runtime 初始化 CatalogClient、`guest.sqlite3` 与 PlaybackService。不存在宿主数据目录、数据库损坏／不兼容、磁盘或监听失败时拒绝，不读取 legacy、不删文件、不回退内存或外部 API。已有 SQLite 将非数据库字节映射为 `LIBRARY_STORAGE_UNAVAILABLE`，版本／内容不兼容映射为 `LIBRARY_DATABASE_INVALID`；均保留文件，不在本批改动该错误语义。

## 调用与所有权

- `session.start(path, body)` 只接受既有目录／片库／播放／状态／账号、追更及预约路由；`null` body 为读，JSON string 为写。请求体最多 32 KiB、路径最多 8 KiB，禁止绝对 URL、fragment 和双斜线路径。业务直接调用 core，路径只是兼容现有共享客户端的操作选择器。
- 每个会话最多八个未接收调用；播放核心仍保留自己的两项准备上限。`call.result()` 返回 `{ status, body: { ok, data | code/error } }` JSON；domain DTO 与 HTTP 一致，不创建另一套剧集或历史模型。
- 成功准备的媒体仍由 call 持有。TS adapter 验证未关闭／未取消和响应成功后同步 `accept()`，才把媒体交给共享 Player。`cancel()`、`dispose()`、丢失调用方或未接收的迟到完成会释放资源；accept 后取消 call 不影响 Player 的媒体，Player 继续用既有 release 路由操作释放。
- `session.close()` 幂等取消所有未接收调用、关闭播放媒体并通知本机监听退出；原生 class drop 同样执行。调用任务意外退出会提供明确失败，避免无限等待。SQLite 已进入阻塞事务的写入不承诺因 UI 取消而回滚；已提交记录保持持久。
- `createNativeTransport(session)` 位于平台无关 core-client，不导入 NSH。App 入口负责创建、注入、关闭；共享页面和 UI 不接触原生 class。

`/api/v1/follow` 的读写分别复用 HTTP 的 `FollowQuery`／`FollowMutationRequest` 和 `AccountService::follow_snapshot`／`set_follow`。owner／epoch 是当前账号前置条件，不是任意账号选择器；未知 query／JSON 字段拒绝。远端 ACK 与完整读取确认分别为 `acknowledged`／`confirmed`，不借用收藏回执或 outbox。取消 call 不承诺撤回已派发的远端请求；service 保持顺序闸门，后续同 scope 完整读取用于观察恢复。游客401、错 scope409、明确拒绝／不完整／服务不可用／未知结果502，消息均来自固定安全错误。

## 媒体边界

每个会话在随机 `127.0.0.1` 端口启动 `http-api::media_router`。仅 GET／HEAD 的不透明媒体路径可用；目录／历史／状态／health 路由不挂载。沿用精确 Host、Origin／cross-site 检查、Range、512 KiB 流块、媒体过期与有界缓存，不接受上游 URL 或文件路径。256-bit 随机会话内媒体句柄是访问凭据，不把 loopback 当作身份认证。媒体字节不经过 TSX／FFI。

## 验证

```sh
cargo xtask test --rust
cargo xtask check
cargo xtask build
cargo xtask test
cargo xtask verify
```

本 crate 测试通过显式 loopback 上游提供合成目录、模型和 MP4；覆盖 HTTP 错误／DTO 对照、SQLite 重开、损坏原文件保留、取消与接收竞态、请求上限、监听停止、media-only 404、来源拒绝和真实 Range 字节。这些 Rust 夹具不访问官网，不证明安装包业务、macOS 输入、Android TLS／解码或发行；这些由 C 后续任务分别验收。物理电视按平台限制记录。

另有四项 `real_mixed` 测试，使用锁定 `nsh-engine` 的公开 Engine／Bundle／HostChannel，在真实 QuickJS 中调用同一注册函数导出的三个 class/module。覆盖宿主应用目录与 SQLite 重开、缺目录／损坏库明确失败且保留字节、pending result 的 cancel／call.dispose／session.dispose，以及未 accept 媒体释放／accept 后保留／close 后释放。测试专用 BridgeFixture 只在 cfg(test) 注册，用于合成 loopback 上游；生产 NativeCore.open 不接受上游或存储路径注入。

Desktop mixed 与 TV 现有 native crate 只调用共享 register；各端 `cargo xtask check` 生成的声明验证其真实导出签名。C2.1 切片时生产页面仍经 HTTP；C2.2 之后由 NativeApp 选择模式并装配。真实 engine 测试不等同两端安装包、官网或宿主销毁验收。新增 engine 测试依赖的安全结果单独记录于功能台账，不因功能测试通过宣称安全门禁通过。

## 应用装配

两端薄 App 注入 NativeCore.open；共享 NativeApp 用 resource 管打开／重试、失效后的迟到 dispose。失败保留存储并复用 Notice，无 HTTP 回退。打开成功先 configureTransport 再挂载同一 App；只有 App 登记 shutdown 后才接管关闭责任。正常卸载由 store 同步触发当前 Player checkpoint，返回完整串行写队列；队列完成（含失败处理）后关闭 adapter。队列请求捕获原 transport，不随下一次配置转移。OS 强杀、VM 直接销毁不能承诺完成 JS 队列，仅保障 Rust 已提交记录，独立安装重启验收需以实际提交为依据。

模式与开发／打包命令见根 README。native 包只含 mode，不含电脑 API 地址；HTTP fixture 和 T0 必须明确选择，不作为原生业务证明。
