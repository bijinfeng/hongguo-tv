# 本机账号会话

`AccountService::open(directory, guest)` 接受宿主明确的数据目录与游客 `LibraryStore`，拒绝把账号库注入为游客库。HTTP/native 共用该协调器；它管理单一本机活动账号，不是公网多用户会话管理器。当前提供官网 QR、手机号／验证码及额外短信验证的协议与本地状态机；恢复本机会话不代表远端凭据仍有效。

成功登录的凭证保存在应用私有目录；正常关闭仅排空会话，不执行退出，下次使用同一目录启动时恢复账号。只有用户明确退出才清除当前凭证；远端过期或撤销仍可能要求重新登录。验收复用正式入口的私有目录，不复制凭证到测试目录，也不在流程结束时自动退出账号。

## 展示身份

登录成功后，红果 Provider 实现用已签名的 App 传输读取 `/reading/user/info/v1/`，取 `user_name` 与头像作为展示身份。这一步是尽力而为：读取失败不让已成功的登录失败，此时保留 Passport 的值。

两个源的差别是实质的。Passport 的 `account/info/v2/` 对未设昵称的账号返回它生成的占位名（“用户”加一串数字），也是登录载荷里唯一的名字来源；阅读接口返回账号实际使用的名字。因此 `AccountProfile::name` 优先取阅读接口，回退到 Passport。头像同理，并按公开图片规则校验：只接受绝对 HTTPS、无凭据与端口，主机属于 `byteimg.com`、`byteacctimg.com` 或 `fqnovelpic.com`；字段可以是裸 URL，也可以是 `{url_list: [...]}`。不合格的值直接丢弃，保留首字回退，不渲染坏图。

会话库中 `avatar` 为可选字段且容忍缺失，升级前保存的会话仍可恢复。资料只在登录成功时读取：恢复旧会话原样返回已保存的身份，启动和 UI 读取都不会重新读取，因此升级前登录的会话或之后变更的昵称／头像要重新登录才会更新。2026-12-10 已在 macOS 正式入口（v0.1.9）用真实账号重新登录后观察到真实昵称与头像写入本机会话；当前结论见[当前验收](../../../../docs/feature-ledger.md)。

## 状态与切换

`Account` 只公开身份、`owner_epoch` 和安全的登录展示状态，凭据不进入 DTO。账号命令必须携带最新快照的 `owner_id`、`owner_epoch`；两者是前置条件，不是任意账号选择器。启动与每次成功提交重新生成 epoch，A→B→A 的旧命令仍会被拒绝。QR／手机号推进另需精确 attempt ID；取消、替换、过期和丢弃尚未提交的网络请求都会使旧 attempt 失效。错误阶段的调用不会取消当前可编辑 attempt。

切换持有协调器锁，先封存并排空旧库和目标库的写会话及已接纳 worker，再原子保存凭据，最后发布新账号、epoch 与库。已接纳的提交与手机号注册设备保存由独立任务继续持锁，设备写入不含账号凭据；caller 取消或响应丢失不撤销提交，通过 `state()` 同时重读账号与历史核对结果。保存失败保留旧 owner 与凭据；已封存的写 token 不重新开放，客户端需重新申请。客户端仍须丢弃旧 scope／操作的迟到响应。

退出只清除当前凭据并切回原游客库，保留各账号的本机历史与收藏；不会把账号数据迁入游客库，也不会替游客启动云同步。观看历史库与写屏障见[存储约定](../../../library/README.md)。

## 云同步与游客导入

`open`、`clone` 和 UI 读取不会暗中启动网络任务。HTTP/native 宿主每个服务实例只显式启动一次 `run_sync(shutdown)`，退出宿主前先同步调用 `stop_sync()` 再发送 shutdown 并等待 worker。第二个 worker 返回 Busy；已停止或被丢弃的实例不能重启。账号恢复后的首轮可能上传既有 outbox 与首次对账候选，真实账号验收必须在启动前取得该范围授权。

单 worker 采用 2 秒合并窗口、90 秒周期和 3 分钟整轮截止。轮次捕获 owner、epoch 与取消代次，先完整 pull/merge，再逐项上传并精确 ACK，全部排空后保存私有刷新凭据与成功时间。网络期间不占账号协调锁，本机注册写入继续可用；历史上传的任一双写失败、ACK／凭据／时间保存失败均保留安全错误，不能报告整轮成功。凭据不进入 Account DTO、错误或日志。

切号、退出、同步停止及整轮超时会拒绝后续过期步骤与迟到的内存状态／凭据发布。已经接纳的 SQLite 操作持有协调锁排空，可能完成其事务；取消不代表回滚，远端已接收的部分双写也不会被虚构撤销。native 关闭在后台等待这些步骤、当前账号库和游客写队列排空；同一目录及其别名重开先等待旧会话释放生命周期锁，首次尚不存在的目录也保持同一身份。优雅关闭等待这些已接纳步骤；直接丢弃 worker future 会立即停止后续步骤，稍后的 `state()` 或切号仍等待存储排空。

显式 Sync 只唤醒已启动的 worker 并返回当前权威状态，不提前返回同步成功；缺 worker 返回 NotImplemented，游客与过期 scope 被拒绝。成功的注册写入在调用方丢失响应后仍会唤醒 worker，失败回执不会触发同步。`state()` 同时对账账号、历史、收藏、待同步数量和真实游客候选；游客快照或候选查询失败不制造零，也不复用旧候选数。

`ImportGuestHistory` 必须显式调用，先等待已接纳的账号／游客 checkpoint，再保持原播放时间导入合法且较新的进度，只生成账号待同步操作，不导入游客收藏，也不修改游客库。watermark 使响应丢失后的重传不会重复导入；队列空间不足时返回真实 imported/remaining，释放空间后可重试剩余项；完全无法接纳时返回 `LIBRARY_SYNC_QUEUE_FULL`，不会把队满伪装成存储未准备。导入与账号切换都持有同一 scope 屏障；取消调用方不撤销已接纳的导入，使用 `state()` 和候选数核对后重试。

## 在线追更

`follow_snapshot` 与 `set_follow` 使用当前账号的 `owner_id`／`owner_epoch`，不依赖同步 worker，也不读写历史、收藏 outbox 或离线队列。游客与过期 scope 在网络派发前拒绝；同一服务内追更读写串行，已接纳变更完成前，后续读取不能越过它。切号、退出及宿主停止会取消旧 scope 的后续派发和结果发布；关闭排空已接纳任务，取消不代表远端回滚。

协议对齐当前 App 实际接口（2026-12-21 真实账号验证；固定提交 `de9712bf358dcbdf8a188e26cba711e3e5354e8a` 中的 `/reading/user/subscribe/*` 在当前上游返回 `code=0` 但不会改变成员，已不再作为有效 wire）：列表 `GET /novel/articleapi/relation/get_user_action/v1/`，固定 `action_channel=9`、`count=20` 和原样 `cursor_str`，解析 `data.mix_data[].video` 及 `data.comment_list_info` continuation（保留旧 `video_data`／直接行形状兼容）；变更 `POST /novel/articleapi/do_action/v1/`，发送明文 JSON `{action_type:34|35, object_type:10, object_id:series_id, business_param:{book_id:0, has_aigc_content:false, modify_count:0, shark_param:{enter_from,page_list,previous_page}}}`。最多100页、2000个唯一成员、8 MiB响应聚合、60秒整轮；聚合按每页完整响应的序列化字节累计，包含重复成员和未知字段。单页最多128行，传输沿用既有响应体上限与单次25秒截止。游标缺失、停滞、循环、继续页没有新成员、后页失败或超预算均拒绝整份结果，不发布部分成员表、不把未翻到的剧视为未追更。

成员身份保留十进制 series ID；卡片缺失或不支持播放时仍保留成员。完结状态只取真实 `series_status`，更新文案、远端已看集和时间字段缺失就省略，不由集数、本机历史或当前时间推算。`set_follow` 发送显式添加／取消目标，不执行 toggle；收到合法 ACK 后重新完整读取，只有观察与目标一致才返回 `confirmed=true`。ACK 后读取失败或不一致保留未确认结果；失响应返回安全的未知结果，恢复先读列表，绝不自动重发 POST。较旧追更请求的刷新凭据不会覆盖同 epoch 已更新的凭据。

本模块的 loopback、临时 SQLite 与合成协议测试仅验证上述边界。正式追更列表、添加／取消、同库重开及可见界面必须分别使用获准的真实账号、真实条目和正式入口验收；缺少真实流程时保持“已实现待真实验收”。当前实际结果以[当前验收](../../../../docs/feature-ledger.md)为准。

## 在线预约

预约与追更共用 `online` 的顺序闸门、scope 取消和刷新凭据 CAS，任一已接纳写入排空前，另一类读取不会越过它；两类业务成员、目标和结果分别表达，不读写历史或收藏 outbox。`reservation_snapshot` 完整拉取账号 `tab_type=13` 的已上线与待上线两组，分别从 offset 0 开始、首轮省略 session_id，后续原样携带服务端返回的 session，subscribe_offset 固定为0。两组合计最多100页、2000个唯一成员、8 MiB完整响应序列化聚合、60秒；单页最多128行。服务端显式前进的空页有效；仅在非空页没有前进 next_offset 时按固定参考推进20，其他停滞、畸形身份、后组失败或超预算均拒绝整份快照。远端计数可选、限u32且保持一致，不由显示条数推算；跨组读取不声称远端原子事务。

固定 `de9712bf358dcbdf8a188e26cba711e3e5354e8a` 的 `lists.go`／`lists_test.go` 要求向 `uncover_subscribe/v` 发送gzip、数字int64 item_id、item_type1、op_type1／2及固定reading元数据，签名使用实际压缩字节。公开目标为 `{kind: item|series, id: string}`，要求canonical正十进制且不超过i64最大值。日历／账号列表使用原始item_id；季列表使用该季series_id，嵌套subscribe_item.item_id仅证明开放预约，两者不能互换或猜测相等。成员优先按item_id去重，缺少时按真实series_id去重；同series不同item保留，无卡片仍保留有效身份，待上线预告不发布为可播Drama。

合法ACK后先保存刷新凭据，再完整读回两组。正向匹配只接受目标种类对应的真实身份；如果任一成员缺少该种身份，未找到目标仍是未知，取消不能标为confirmed。ACK、成员观察和用户目标分别记录；读回失败或证据不足保留未确认状态，失响应先只读核对、不自动重POST。共享生命周期、caller丢失、停止和凭据保存失败规则与追更一致。

协议、gzip、完整分页、跨种身份、负观察、失响应与生命周期使用loopback／临时SQLite合成回归；它们不构成预约功能验收。真实列表、日历／季入口、预约／取消和同库重开仍需正式入口、获准真实账号与实际流程，当前结论看[当前验收](../../../../docs/feature-ledger.md)。

## 存储

| 路径                     | 内容                                                 |
| ------------------------ | ---------------------------------------------------- |
| `account.sqlite3`        | 当前身份与私有凭据，以及剥离账号凭据后的注册设备信息 |
| `guest.sqlite3`          | 原游客历史                                           |
| `accounts/<uid>.sqlite3` | 固定绑定该 UID 的本地历史                            |

会话库 `application_id=0x48474143`、`user_version=1`，单行保存；payload／device 各限 128 KiB。SQLite 使用 `synchronous=FULL`、`secure_delete=ON`、DELETE journal；阻塞操作在 `spawn_blocking` 中串行执行。Unix 新目录 0700、会话文件 0600，拒绝非普通会话文件；这不是系统钥匙串或数据库加密实现。只初始化空库，不导入 legacy 数据；损坏、未知版本和身份／凭据 UID 不一致均拒绝恢复并保留原文件。

旧 `apply_history` 没有 generation，只在服务启动后尚未切换过的游客状态兼容。账号状态及本次服务内任何成功切换后，即使已退出，也返回 `SessionExpired`；正式客户端始终使用注册写会话。

## 验证边界

`cargo test --locked -p hongguo-provider-hongguo` 与 `cargo test --locked -p hongguo-library` 包含合成协议响应、真实 loopback 传输、临时 SQLite、attempt 失效、A→B→A、并发 checkpoint、双写／精确 ACK、超时／关闭、部分导入与存储故障回归。它们不能证明真实登录、短信投递或远端 MFA 可用。正式 Desktop 已观察真实扫码登录、同库重启恢复及退出清除凭据；账号观看记录隔离和其他平台／手机验证仍待验，见[当前验收](../../../../docs/feature-ledger.md)。本批离线回归不计为真实账号的云拉取、云写入、跨设备冲突、收藏同步或游客导入验收。
