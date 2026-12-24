# 本批草稿 PR 交付记录

2026-12-24，用户授权为本群成果提交、推送并创建中文草稿PR，未授权合并、自动合并或部署。本记录补充前述按时间保留的归档、实施及复验报告；此前“未提交”“尚未运行完整verify”等句子描述当时状态，最终交付以本记录和PR检查结果为准。

## 范围与基线

启动时dartfish分支为 `bijinfeng/chore-archive-openspec-changes`，HEAD `d28832ad1267918c8aefe09e02f153e0ac8fae6d`，实际142个dirty路径；已逐路径重新核对，未直接使用过夜的旧清单当作当前状态。GitHub认证有效，仓库为 `bijinfeng/hongguo-tv`，默认分支master；该head未发现已有PR或远端分支。

从origin获取最新主线后，工作区安全fast-forward到 `7123b16538b3d07bd7a48795bdfba49451ddbd11`，保留全部本群改动。主线新增的 `add-background-playback`、`restore-focus-visibility-semantics` 两项active changes属于其他群，原样保留，不纳入本次归档或实施。此次PR只包含原9项OpenSpec归档与规范同步、过时任务清理、官网纯文字降级/README引用修复、登录刷新凭据持久化修复与合成回归及对应证据说明。

本批9个归档主范围仍 **174/194、20项未完成**，另外2个历史归档的5项为113/118，未混入本批计数。新发现P2已由独立源码复核确认在当前发现范围解决，不能算成library7.3整项完成；未授权图标采用文字降级，不代表获得法律授权、品牌审批或已上线。

## 公开文档与证据边界

准备公开提交时，移除了文档中真实运维地址/IP、保留账号所关联的具体收藏/预约/追更目标及原会话消息标识。`status.example.invalid` 为去敏占位地址，不能用来复现真实健康探测；`authorized-*-target` 只指原指定范围，不能据此扩大写入授权。`$WORKTREE`、`$MAIN_CHECKOUT`、`$APP_DATA` 表示本地角色路径。原始去敏映射与详细执行证据只留在本机忽略的artifacts及临时证据目录，不加入Git；文档保留原时间、命令、证据类型和结果，未改变任务勾选或虚构验收。

## 测试边界重新核对

前轮将整个媒体测试阶段一概视为禁止，范围过宽。2026-12-24重新核对实际默认verify调度、测试输入与目的：相关既有测试使用显式合成响应、自有明文/已知密钥/密文、手写元数据和loopback服务，验证既有实现功能正确性、互操作与失败边界；未发现未知密钥恢复、密码分析、新破解算法、保护绕过、真实受保护媒体抓取或受保护音乐获取目标。没有修改密码学、签名或媒体实现。

因此本轮可以在仅对命令进程排除干扰loopback的代理环境后正常运行原完整verify与原Git hooks，不修改hook、不筛测试、不用no-verify或其他通道绕过。此前失败记录仍为真实历史，不被抹去；本轮结果另记。默认verify不含 `--all` 的站点发布清单抓取/构建阶段，不部署、不发送告警、不写真实账号。

站点源码23路径维持独立验收输入范围；独立Chromium验收仅证明官网0.3文字降级分支。既有390宽菜单Escape关闭后焦点停在BODY的P2仍保留，未扩展为完整键盘验收。登录修复的5项合成定向回归及独立源码复核只覆盖所指SHA，不是真实登录、账号云服务、原生宿主或完整产品验收。

## 仍未完成的用户任务

20项逐条编号、真实缺口与最小下一步见[用户清单](./2026-12-23-verify-closeout.md)。Windows/Linux实际宿主、TV原生输入/读屏、真实账号导入/再导入与事件、告警接收人/演练、同部署连续24h历史及p95真值仍未由本次提交或CI证明；没有为了全绿改写事实。library7.3仍需独立业务UI原始证据可复核性及完整收尾条件，P2修复和工程门禁不能替代它。

## 本地与远端结果

本轮完整 `cargo xtask verify` **退出1**。仅命令进程排除大小写HTTP/HTTPS/ALL代理；doctor、全部只读门禁、三端check/build、Rust workspace与doc测试通过，harness入口2通过，desktop入口18通过/60跳过；TV入口16通过/1失败/63跳过。失败为 `TV host focus events own editing, dismissal and queued return cancellation` 等待 `id:suggestion-drama:123` 超过5000ms，UI阶段未执行，不能称完整verify通过。

随后只做一次定向复现：`cargo xtask test --target tv --filter 'TV host focus events own editing, dismissal and queued return cancellation'`，相同命令级代理排除，实际0通过/1失败，6秒内同一断言超时。测试和相关TV入口、HttpFixture、Search页面与 `7123b16538b3d07bd7a48795bdfba49451ddbd11` 的master逐字节相同，无本群diff；没有另起纯净主线重跑整套，因此不将“路径未改”夸称为已独立证明纯主线必然失败。没有修改其他群的焦点实现或使用其运行宿主。

环境：macOS 27.2.1（26B131）arm64，Rust 1.97.0，NSH 0.10.1（b799cb0）；TV测试是仓库headless native合同runner与合成网络，未使用AVD、真实账号或原生图形用户流程。首次编译describe/test宿主耗时较长，但持续有编译进展，未盲目重启。

当前OpenSpec检查：另群active **2/2**通过；主规范 **55/56**，未改的 `continue-watching` 超长正文仍失败；归档 **36/47**，11个归档合计25项真实未完成（本群20＋历史5）。这些失败均未为了PR改写。站点23输入与既有独立验收完全匹配；源码服务/测试SHA仍为独立复核范围内的版本。文档相对引用及diff检查通过，公开文档去敏没有改变任务状态。

正常本地commit还暴露了另一项真实工具缺陷：pre-commit将暂存Rust blob复制到scratch，只复制变更文件，却让rustfmt递归解析 `#[path]`/外部模块，因此源文件已经格式化仍会因scratch缺少未暂存子模块而拒绝。最初正常commit退出1、未生成提交，原错误和index状态已保存，没有关停hook或用工作树内容替代暂存内容。

经领队明确纳入必要修复范围，在受版本管理的 `tooling/xtask/src/hooks.rs` 中仅为原rustfmt调用增加 `skip_children=true`：仍对**每一份**暂存Rust blob执行原 `--check`，显式传入的暂存子文件仍单独检查；不递归查找未选中文件，不读取完整工作树掩盖部分暂存错误。共享安装脚本、仓库配置、pre-push和文件选择规则未改。既有临时Git仓库框架新增3项有价值回归：合法路径/普通子模块及空格路径、index正确但工作树未格式化可过；index子文件错误而工作树正确必须拒绝；index父文件错误而工作树正确必须拒绝，均核对index/工作树/status不被修改。

正向回归先在旧实现实际失败，原因正是scratch缺子模块；修复后 `cargo test --locked -p xtask hooks::tests::` **10通过/0失败**，`cargo clippy --locked -p xtask --all-targets -- -D warnings`、rustfmt与diff检查通过。完整verify的TV失败仍是独立阻塞，本工具修复不将它掩盖，也不把定向hook测试当成完整门禁。

已准备准确草稿PR正文和可恢复本地提交；仓库强制pre-push仍会运行原完整verify，不能使用no-verify、改hook或另一推送通道绕过。最终本地提交号、正常推送的实际结果及PR是否创建另在群聊交接，不把准备工作说成已开PR，也不把工作区或分支成果描述为已合入master。原始日志、环境/宿主指纹、逐路径对照及公开文档审计保存在忽略目录 `artifacts/openspec-pr-2026-12-24/`，不纳入公开Git提交。

## TV 夹具阻塞修复

恢复交付时重新确认本地提交 `17a5cfb4829f09870f748f0c5dce21c06c26a9c6`、原分支及干净工作区；尚无同名远端分支或PR。远端master已推进到 `22c10942812db94425da29256b1337bca2311fad`，增量仅涉及CI工作流与xtask的CI/workflow校验；`git merge-tree --write-tree HEAD origin/master` 无冲突，保留原提交，不改写主线或其他群工作区。

本群独立诊断将上述TV超时定位为测试自身的合成网络漏项：`/api/v1/providers` 落入通用 `items/has_more` 响应，registry无法读取 `providers`，没有可搜索来源，因而根本未发起建议请求。只集成 `packages/app/test/target-shell.ts` 的13行响应分支，提供启用的hongguo、search/suggestions能力及启用的hongguo.app路由；字段对应现有registry消费边界与原生bridge的ProviderList响应外层。未改生产源码、断言、时钟、等待条件或超时，没有使用设备。

集成后仅对命令进程排除大小写HTTP/HTTPS/ALL代理，执行 `cargo xtask test --filter 'TV host focus events own editing, dismissal and queued return cancellation'`，不向NSH传设备或原生宿主参数：Rust前置套件通过，默认headless TV目标用例 **1通过/0失败**，desktop/harness匹配0项。`cargo xtask check` 三端类型检查通过。夹具文件SHA256为 `2026d7725e5bc35a7fd7c24690255e7582b85a9ab1b734b3f9a3f1d48e8d6886`，独立诊断最终日志SHA256为 `e86881fbc26e593ab4ca6097eaf6b3c79dededcedca36b1391f9424714ea8be0`；本地日志为忽略证据目录下的 `tv-focus-integrated.log` 与 `tv-fixture-check.log`。

本次只修复工程夹具阻塞，20项真实未完成边界和既有官网焦点P2不变；定向成功不替代完整verify或真实宿主验收。正常pre-commit、pre-push完整verify和远端PR的最终结果另以本轮实际命令及群聊交付记录为准，禁止把尚未执行的推送或整条门禁写成成功。
