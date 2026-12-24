# 独立审查反馈修复与安全复验

2026-12-24最终官网纠正：按用户要求恢复原页头、页脚及favicon，撤回本批纯文字降级和禁图标限制。官网0.3恢复未勾选；最终主范围 **173/194、21项未完成**，官网 **49/55**，历史 **113/118** 不变。以下独立字标验收、174/194及20项均为已撤回分支的历史，不是恢复后的验证；既有账号/工具审查范围保留。最新源码与验证见[交付记录](./2026-12-24-pr-delivery.md)。

## 版本、范围与新增结果

2026-12-23，dartfish 分支 `bijinfeng/chore-archive-openspec-changes`，原始与最终 HEAD 均为 `d28832ad1267918c8aefe09e02f153e0ac8fae6d`。主仓库 `$MAIN_CHECKOUT` 为同HEAD的干净 master，未包含任何本轮未提交成果。根AGENTS、RTK和OpenSpec apply规则重新核实；相关目录无更深规则。保留此前136个dirty路径及全部并发成果；本复验轮不修改站点输入或生成文件，没有提交、推送、部署或全局配置变更。

本复验曾以删除README图标处理失效引用，错误扩大了官网文字降级范围；2026-12-24按用户纠正恢复原居中图标，仅修正资源路径，不再把删品牌图标作为交付成果。独立官网0.3验收证据补入。**21项中总计完成1项、保留20项，174/194不变**，本复验没有新增整项勾选；历史5项仍113/118且不纳入实施。新增辅助证据包括原始授权定位、当前保留账号真实服务读写、账号防御性测试与三端check/build/quick；不得将这些单独称为任务全覆盖或独立全面审查。

## 原授权与当前环境

原始消息经Orca搜索及本机ZCode原始会话只读核对：

- 会话 `[原始授权会话ID已去敏]`。
- 用户消息 `[原始授权消息ID已去敏]`，UTC `2026-12-20T20:35:31.285Z`，原文“账号授权的问题我授权，你大胆的验证”。
- 前邻助手消息 `[授权相邻消息ID已去敏]` 讨论真实账号验收。原计划/manifest限定保留账号，收藏 `authorized-favorite-target` 取消/恢复、预约 `authorized-reservation-target` 添加/取消及worker既有历史/outbox。该授权不因旧报告保守表述而失效；不能仅凭仓库文字扩展到新导入数据、通知已读、其他目标、注销或其他客户端。

当前数据目录 `$APP_DATA`，账号文件600，1条非空session，只查数量/存在性，未读出或复制凭据。确认无其他进程占用后，`cargo xtask api --data-dir '<上述原目录>'` 启动当前源码core-api于临时端口65195。账号已登录，sync idle/pending0，连贯状态同owner，25历史/1收藏；真实预约列表为空。指定预约添加及恢复取消均ACK=true、confirmed=true、无reconciliation_error，最终完整成员集合恢复原状。追更/通知只读200，均0成员，无消息写入；最后仍登录/pending0/游客历史0。进程已SIGINT停止，端口不作为交付启动条件。

证据在忽略目录 `artifacts/openspec-review-fix-2026-12-23/`：`original-auth-search.json`、`original-auth-context.json`、`retained-preflight.json`、`retained-api-preflight.json`、`retained-reservation-check.json`、`retained-final-read.json`、`retained-api.log`。证据仅本机留存，不回传账号标识或凭据。原始上下文包含无关历史，只以以上准确消息和邻接范围作为授权依据。

## 21项最终交接

原文及原实现证据位置见[逐项实施报告](./2026-12-23-task-completion.md)对应行。本表仅列本复验增量与实际缺口；“保留”不是绝对无法完成。

| change／任务 | 最终状态／新增证据 | 剩余最小条件 |
| --- | --- | --- |
| website 0.3 | 未完成；按用户纠正撤回降级并恢复原图，旧独立验收限历史输入 | 原任务保留；不推断法律授权、部署或完整键盘验收 |
| website 0.4 | 保留，通道/接收人无可定位确认 | 运维确认现有配置和接收人，不需回传秘密 |
| website 7.3 | 保留，单刻readyz不等于24h | 同一部署完整24h导出，目标/时间/延迟/字节/失败/缺测；领队安排观察，未写轮询 |
| website 7.4 | 保留，本地边界不是真实告警 | 已授权演练环境、实际接收人及失效→告警→恢复证据；不自行停生产或外发 |
| website 8.1 | 保留，文字降级已撤回 | 地区来源、域名证书与免责声明/许可核对仍未闭合，不能伪造品牌批准 |
| website 8.3 | 保留，无同窗真值/p95 | 使用7.3窗口计算误报率和p95，记录未验限制 |
| TV 5.5 | 保留，三端check/build新增通过 | 固定JDK25.0.3及NSH Android runtime、可用TV宿主、正式真实流程/设计对照 |
| TV 6.3 | 保留，已有账号不等于TV矩阵 | 原范围账号在可用TV正式入口复验管理、屏障与焦点；新增清空范围不能推定 |
| TV 6.4 | 保留，当前追更/通知读200但空 | 真实成员/事件、取消失败与身份/焦点原生矩阵 |
| TV 7.1 | 保留，未新增短信或导入写入 | 可用TV、真实挑战/取消/失败及明确导入数据范围 |
| TV 8.2 | 保留，三端静态/构建不是输入验收 | API34与macOS完整输入/读屏、包来源同版本记录；无连接设备 |
| chrome 4.4 | 保留，原4组macOS只是局部 | Windows真实机器/会话及几何、命中、Snap/双击；macOS剩余系统矩阵 |
| chrome 6.2 | 保留，本机为macOS | Linux GTK实际边缘指针缩放，不降低为静态检查 |
| native-core 3.2 | 保留，desktop build通过 | 正式native合法直接媒体搜索/播放/续播和输入矩阵；不得解密/绕过保护 |
| follow 5.4 | 保留，真实列表读200/0成员 | 原生正式入口非空列表及主题/输入/焦点；不擅扩新追更目标 |
| library 7.2 | 保留，当前25历史/1收藏、scope一致，既有授权已证实 | 显式导入/再导入（游客0且无新增数据范围）、完整失败恢复、跨设备/适用TV；已有拉取/收藏结果不否认 |
| library 7.3 | 部分推进，防御性111项、三端check/build、quick166项通过 | 独立全面存储/凭据/功能审查、候选冻结及完整verify未执行阶段；不自勾独立审查 |
| notifications 4.3 | 保留，真实读取200/0提醒 | 真实更新/上线事件→提醒→已读→重启/owner；未授权新消息写入 |
| reservations 4.2 | 保留，指定目标真实添加/取消confirmed且恢复 | 正式入口待上线季入口、返回、完整失败恢复；本次API不是UI验收 |
| reservations 4.4 | 保留，三端build不等于视觉输入 | 可用原生宿主、真实账号主题/字号/按键/焦点/动效与读屏 |
| guest-history 4.2 | 保留，无新增假记录 | 合法真实播放形成历史、长列表/失败/重启与多宿主集成；不做受保护媒体处理 |

## 门禁与防御性审查准备

后续[阶段核对报告](./2026-12-23-verify-closeout.md)已明确：默认verify的Test包含workspace媒体解密用例，前轮对此一概禁止的判断过宽，2026-12-24已纠正并完整执行，实际失败在TV焦点；仍不以过滤/排除包冒充完整verify。该报告提供20项直接用户清单及公开历史401/部署身份未知的精确24h交接；不重复前轮已过门禁。

所有执行日志绑定本HEAD与未提交源码；本复验没有新增业务源码，后续仅README和证据文档变化。未改依赖，未重跑无关安全/媒体测试；未通过任何解密、密码分析或保护绕过来验证。

| 命令 | 结果及真实边界 |
| --- | --- |
| `cargo xtask verify`（两次，含一次直接失败复现） | 实际失败：xtask fixture `generic_server_binds_loopback_and_serves_raw_bytes` 在server.close后预期GET失败却成功，165通过/1失败；此前doctor及format/lint/codegen/deps/i18n/release/workflows通过。完整后续阶段未执行，不能称完整verify通过 |
| 局部fixture重试，命令级移除HTTP/HTTPS/ALL代理环境 | 1通过；当前环境存在大小写代理而无NO_PROXY，局部移除后恢复。未改系统代理或源码 |
| 命令级移除上述代理的 `cargo xtask verify --quick` | 166 xtask测试及所有只读门禁通过；quick不是完整verify，不借它掩盖真实完整失败 |
| `cargo xtask check` | harness/desktop/tv全部通过，含受影响TS/NSH检查 |
| `cargo xtask build` | harness/desktop/tv全部通过；不是安装包/实际TV宿主验收 |
| `cargo test --locked -p hongguo-provider-hongguo --lib account::` | 111通过、0失败，合成/隔离防御性回归，不是真实云/独立全面审查 |

审查准备定位：`crates/provider-hongguo/src/account/persistence.rs:42` 打开与目录700/文件600、regular-file拒绝、SQLite secure_delete/FULL/DELETE及quick_check；`:151` replacement有校验/128KiB限制/立即事务/单行确认。`service.rs:140` owner/epoch校验，`:160`显式数据目录与owner分离。现有stale_scope、owner_switch、reopening、failed_session_publication、delayed_logout/cancelled commit、corrupt_session、identity mismatch和显式幂等import测试提供审查入口，未发现本轮必须修改的具体缺陷；这只是实施者准备，不是独立全面正确性结论。

## 独立官网验收与P3修复

独立报告 `/tmp/dartfish-acceptance.7Jplil/REPORT.md` 由领队持有；Astro check12文件0问题、4项既有测试、3HTML子路径构建与1项产物测试通过，真实Orca Chromium。23输入聚合SHA256 `1deb891d0ae8d5ef341c2f24ab7918b0f565621178c32f200f170452443f670a`，9产物聚合 `ea8e70af99900902c3f88012cfaa547d9ded5da21f0f5b54422af9b28d7f93c3`，本复验未改变站点输入。

既有P2：390宽菜单打开→Tab链接→Escape后activeElement=BODY，未恢复按钮；HEAD已有SiteLayout closeMenu/Escape逻辑，不是移除图标引入。本轮不修、不算新增任务，0.3通过不覆盖完整键盘焦点、TV/native/账号云写/生产/24h。

当时删除README中失效的 `./apps/site/public/brand/app-icon.png` 引用是范围错误，正确处理应为修路径而非删品牌。2026-12-24恢复原居中图片、88×88尺寸及“红果短剧图标”alt，改引仓库现有 `./packages/ui/assets/brand/app-icon.png`，与历史原图逐字节一致，未复制新图或恢复官网public输出。此前对README/docs/.github直接引用、dirty逐路径SHA256及启动136路径比较的检查仍是当时快照，见 `final-files.json`、`final-audit.json` 和 `document-validation.log`；不是本次恢复后的新验证。库/预约archive、completion、closeout/review和台账的原任务计数不变。

最终文档验证：`openspec list --json` active0；`openspec validate --changes --strict --json` 0/0通过；`--specs --strict --json` 55/56，唯一失败为既有未改的continue-watching正文超500字符；`--archived --strict --json` 36/47，11归档25项未勾选（主20＋历史5），均真实未完成而非本轮格式缺陷。`git diff --check`通过；README及本轮归档报告/archive相对引用0缺失，审计主174/194、历史113/118。最终dirty138路径，启动136全部保留，7份现有文档有意更新、新增根README dirty与本报告，site输入0变化；逐路径指纹以最终外部JSON为准，避免报告自引用哈希。

交代码审查：`git diff -- README.md docs/feature-ledger.md`，另直接读取本报告及completion、library/reservations/website archive（这些新归档文件未跟踪，普通git diff不会展示），执行 `git status --porcelain=v1 -uall` 获取全部此前成果。原官网启动命令与逐项未验边界见completion；本轮无需再启动API或复制保留账号数据。禁止将自测当作独立验收。
