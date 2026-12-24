# 本批草稿 PR 交付记录

2026-12-24，用户授权为本群成果提交、推送并创建中文草稿PR，未授权合并、自动合并或部署。本记录补充前述按时间保留的归档、实施及复验报告；此前“未提交”“尚未运行完整verify”等句子描述当时状态，最终交付以本记录和PR检查结果为准。

## 范围与基线

启动时dartfish分支为 `bijinfeng/chore-archive-openspec-changes`，HEAD `d28832ad1267918c8aefe09e02f153e0ac8fae6d`，实际142个dirty路径；已逐路径重新核对，未直接使用过夜的旧清单当作当前状态。GitHub认证有效，仓库为 `bijinfeng/hongguo-tv`，默认分支master；该head未发现已有PR或远端分支。

从origin获取最新主线后，工作区安全fast-forward到 `7123b16538b3d07bd7a48795bdfba49451ddbd11`，保留全部本群改动。主线新增的 `add-background-playback`、`restore-focus-visibility-semantics` 两项active changes属于其他群，原样保留，不纳入本次归档或实施。此次PR包含原9项OpenSpec归档与规范同步、过时任务清理、README引用修复、登录刷新凭据持久化修复与合成回归、交付必需的hook/夹具修复及对应证据说明。官网图标删除及纯文字降级已按用户纠正撤回，保留原有品牌展示。

本批9个归档主范围最终 **173/194、21项未完成**，官网0.3因撤回降级恢复未勾选，官网49/55；另外2个历史归档为113/118、5项未完成，未混入本批计数。新发现P2已由独立源码复核确认在当前发现范围解决，不能算成library7.3整项完成；恢复原品牌展示不代表已核实法律授权、品牌审批或已上线。

## 公开文档与证据边界

准备公开提交时，移除了文档中真实运维地址/IP、保留账号所关联的具体收藏/预约/追更目标及原会话消息标识。`status.example.invalid` 为去敏占位地址，不能用来复现真实健康探测；`authorized-*-target` 只指原指定范围，不能据此扩大写入授权。`$WORKTREE`、`$MAIN_CHECKOUT`、`$APP_DATA` 表示本地角色路径。原始去敏映射与详细执行证据只留在本机忽略的artifacts及临时证据目录，不加入Git；文档保留原时间、命令、证据类型和结果，未改变任务勾选或虚构验收。

## 测试边界重新核对

前轮将整个媒体测试阶段一概视为禁止，范围过宽。2026-12-24重新核对实际默认verify调度、测试输入与目的：相关既有测试使用显式合成响应、自有明文/已知密钥/密文、手写元数据和loopback服务，验证既有实现功能正确性、互操作与失败边界；未发现未知密钥恢复、密码分析、新破解算法、保护绕过、真实受保护媒体抓取或受保护音乐获取目标。没有修改密码学、签名或媒体实现。

因此本轮可以在仅对命令进程排除干扰loopback的代理环境后正常运行原完整verify与原Git hooks，不修改hook、不筛测试、不用no-verify或其他通道绕过。此前失败记录仍为真实历史，不被抹去；本轮结果另记。默认verify不含 `--all` 的站点发布清单抓取/构建阶段，不部署、不发送告警、不写真实账号。

历史站点独立Chromium验收仅证明当时官网0.3文字降级分支，不适用于恢复图标后的输入；新验证另记。既有390宽菜单Escape关闭后焦点停在BODY的P2仍保留，未扩展为完整键盘验收。登录修复的5项合成定向回归及独立源码复核只覆盖所指SHA，不是真实登录、账号云服务、原生宿主或完整产品验收。

## 仍未完成的用户任务

21项逐条编号、真实缺口与最小下一步见[用户清单](./2026-12-23-verify-closeout.md)：原20项边界不变，新增恢复未完成的官网0.3。Windows/Linux实际宿主、TV原生输入/读屏、真实账号导入/再导入与事件、告警接收人/演练、同部署连续24h历史及p95真值仍未由本次提交或CI证明；没有为了全绿改写事实。library7.3仍需独立业务UI原始证据可复核性及完整收尾条件，P2修复和工程门禁不能替代它。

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

## 正常 pre-push 的 Git 夹具隔离故障

TV夹具及前述交付记录已通过正常pre-commit/commit-msg形成新提交 `18622b9af627a246c06464cf8f2fc9a6f93cbc41`，原 `17a5cfb` 保留。夹具的独立源码/字节/日志复核确认该单例范围无功能问题，没有独立重跑NSH；该provider对象仅为当前registry消费字段投影，不是完整ProviderDescriptor DTO。

随后一次正常 `git push --set-upstream origin bijinfeng/chore-archive-openspec-changes` 被原pre-push完整verify拦截：xtask **166通过/11失败**，未进入后续产品check/build/TV/UI阶段。8项hooks失败均在临时仓库初始化后的 `git add dprint.json`，继承hook的仓库环境使Git指向外层仓库；CI的提交范围、发行清单范围和Git失败回退3项在初始化后读取时仍继承外层选择，分别出现无效提交范围、错误全矩阵和缺少预期回退原因。不是此前TV超时或同步fixture超时，也未证明整个主线在任意环境必然失败。

此故障还误写共享Git配置的bare与local身份字段。已先将完整污染配置私下备份（文件权限600、父目录700，不入Git），只将有运行前证据的 `core.bare` 恢复false，逐键核对其他字段没有改动；主仓库与本工作区恢复非bare且当时均干净。原local `user.name/email` 缺少可靠快照，不能用全局身份或合成测试值推断原值，因此未猜测还原未知原值。

按后续明确处理决定，再备份清理前配置，并仅移除仍精确等于本次已证实合成值的local身份覆盖；未改其他键或全局配置，未覆盖任何并发新值。这是清除已确认污染，不是宣称恢复未知原local配置。只读核对 `17a5cfb` 与 `18622b9a` 的作者及提交者署名完全一致，且均非合成身份；后续获准提交时仅用命令级配置显式沿用该既有署名，不从污染配置或全局fallback猜测，也不持久写入新local身份。身份清理阶段没有提交或改写历史。

未提交的根因修复只在test构建中对这些指定Git夹具及其读取调用清除Git仓库本地环境，包含gitdir/worktree/index/common/object目录、参数配置及编号配置项；生产构建继续执行原Git调用，不改变共享hook或pre-push。新回归以纯合成的牺牲外层仓库注入hook环境，分别运行hooks与CI测试，逐字节核对外层config/index/refs/工作树和其他文件不变。旧实现已在该牺牲仓库复现污染，修复后回归通过；真实共享库未被用于故障注入。修复后共享配置哈希与最小恢复后的值一致。

验证命令 `cargo test --locked -p xtask process::tests::git_fixtures_ignore_hook_environment_without_touching_outer_repository -- --exact --nocapture` 在修复前 **0通过/1失败**（外层合成仓库确被修改），修复后 **1通过/0失败**，其子进程覆盖原hooks和CI套件。随后原定向 `cargo test --locked -p xtask --bin xtask hooks::tests::` **10通过/0失败**、`cargo test --locked -p xtask --bin xtask ci::tests::` **15通过/0失败**；`cargo clippy --locked -p xtask --all-targets -- -D warnings`、`cargo fmt --all -- --check`、`git diff --check` 通过。没有为此重跑完整verify、修改门禁或进行真实配置故障注入。

上述隔离修复随后完成独立复验：三份Rust源码冻结指纹匹配，范围内无确认P0/P1/P2修复缺陷，生产Git/pre-push完整verify语义及原断言未变。独立隔离编译并执行新回归 **1通过/0失败**、hooks **10通过/0失败**、CI **15通过/0失败**，外层牺牲仓库全部文件bytes不变；旧版亦独立重现污染机制与CI三项失败。该结论只覆盖本次隔离修复，不是整仓批准或真实宿主验收。

复验冻结源码SHA256：ci `12ae7fd645a1a41c486ca5c575fc1523c65c70d5e6776e480739f85badfd363e`；hooks `fc5d508a3b82113bc22a6a854b64e424a0d23b87a2f66bc333d3ea3b539af8fb`；process `15b5477300d0d2b15c7ec842c276a782b838420f0b735aa98da6f2c20040990c`。复验后恢复正常提交/推送流程，完整pre-push及远端状态以本轮实际命令和PR记录为准，不用旧dirty聚合背书新文档或提前宣称门禁通过。

20项任务边界不变，不因工具修复宣称完整verify通过。真实失败日志与隔离前后回归保存在忽略目录的 `push-tv-fixture.log`、`git-isolation-before.log`、`git-isolation-after.log`，配置私下备份位置仅向领队交接。

## 隔离快照偶发失败与诊断增量

隔离修复及独立复验记录已正常提交为 `6ed5f11ce466323dfc2f09364ca6caf846369d42`，原两次提交未重写。随后一次正常推送的原完整pre-push仍退出1：只读阶段xtask **178通过/0失败**，三端check/build通过；Test阶段workspace再次运行xtask时 **177通过/1失败**，新隔离回归在 `repository_bytes` 的文件读取遇ENOENT。原日志缺少具体合成路径和快照阶段，尚未解释偶发性或证明生命周期所有者；不能把它写成此前TV失败或已解决的根因。本轮完整入口/TV/UI阶段未执行，未推送或创建PR，共享配置前后哈希相同且仍非bare。

仅为该回归补充可诊断性：目录枚举、目录项、元数据和文件读取均携带完整合成相对路径及基线/子套件后快照阶段；失败时保留整座合成仓库。读取失败仍立即失败，未忽略NotFound、跳过Git文件、缩减快照、放宽不变性断言或改变生产逻辑。

已有有界安全实验中，workspace实际测试构建的单回归 **1通过/0失败**，默认并发的同一xtask构建中新回归也通过，另3个带独立Trace2记录的并发单回归均 **1通过/0失败**。这些通过均未复现原缺失路径，Trace2中的Git维护调用也不是其因果证明，因此该增量仅称诊断增强，不称根因修复。默认并发辅助场景另有loopback关闭断言失败，当次未清代理，未独立对照其唯一原因；不扩展调查或改变该无关用例。原真实门禁失败、辅助实验及Trace2证据均保留在忽略目录。

诊断最小增量随后完成独立复核，冻结process源码SHA256为 `7236eeca1fe365b797e1a03a740f1006d16ddfefe58f4c2101252b89f33648b7`，范围内无确认P0/P1/P2问题：整座合成仓库bytes、`after == before`、子套件成功断言及NotFound失败条件均保留，生产行为、hooks与环境隔离未改。独立最小4探针通过，仅证明诊断和失败留存边界，不等于复现或修复原ENOENT。留存目录的私有性结论仅适用于当前macOS默认私有父目录，代码没有为所有TMPDIR或平台主动设置0700，不作跨平台私密性保证。

复核后恢复正常提交和一次正常推送，不先重复手工完整门禁。即使此次通过，也保留原偶发失败尚未解释的事实；若失败，使用新增路径/阶段信息交付，不无限重试至绿。20项真实未完成任务和其他验收边界不变，最终提交、完整门禁及远端PR状态以本轮实际命令和PR记录为准。

## README 范围纠正

用户指出README图标被错误删除后，明确撤回前轮把官网文字降级扩展到README的处理。失效引用应修正资源路径，而不是删掉README品牌展示；该删除不再作为本PR的交付成果，也不要求用户为保留既有图标重新提供权利证明。当轮未改官网；随后用户继续纠正官网删图，恢复见下节。

恢复历史README原居中img块、88×88尺寸及“红果短剧图标”alt，只将src改为 `./packages/ui/assets/brand/app-icon.png`。该现有资产与 `7123b165:apps/site/public/brand/app-icon.png` 的历史原图逐字节一致，均为67982字节、SHA256 `d570d63cc9b26f2e194c6fd99b18cb45feccfa64fbba018bfbbbabd952f00a3a`；不生成、替换或重复拷贝图像。仅检查引用目标、字节一致性、原布局/alt和diff；本次正常push仍执行原完整pre-push，新结果单独绑定本次提交，不能把此前6a1d48d7的通过直接套用。原20项任务状态及根因诊断边界不扩展。

## 官网图标范围纠正

用户继续指出官网图标不应被归档工作删除，本次撤回该范围扩张，恢复原页头30×30、页脚34×34及favicon的同一图像；原布局、尺寸、间距和主题样式一并恢复。`SiteLayout.astro`、`global.css`、`package.json`及恢复的 `public/brand/app-icon.png` 与归档前 `7123b165` 及本次读取的master `f53f7ab3315de38a5118e7582e0779ef466908d9` 逐字节一致。原图SHA256仍为 `d570d63cc9b26f2e194c6fd99b18cb45feccfa64fbba018bfbbbabd952f00a3a`，没有生成新图或改设计；README保持上节已恢复的88×88及packages/ui引用。

仅撤回本批新增的禁图标产物测试、附加build步骤和README限制，保留原4项测试及中性的开发命令说明。PRODUCT原有待确认项不变，移除的只是本批追加的删除展示政策。官网0.3原文保留并恢复未勾选，最终9项归档173/194、21项未完成，官网49/55；历史113/118、5项另计。其他归档、凭据、hook/夹具修复不改，不重开生命周期，不把恢复现有品牌写成法律授权确认或已上线。

本次实施自测：`pnpm check` 11文件0错误/警告/提示，`pnpm test` 原4项全过，`pnpm build`及 `BASE_PATH=/hongguo-tv/ pnpm build` 均产出3页；沿用已有release快照，未抓取或部署。最终23个站点输入聚合SHA256为 `e655b0c78b14acf75d6d4819a0ef206d6854221982cf1ce62d8baf860ce4d192`，根路径和子路径各10文件的构建指纹保存在本机忽略证据中。

真实Orca Chromium在子路径预览首页/下载页、1440与390宽、浅深主题共8个组合核对：页头/页脚img均complete、naturalWidth1024、实际尺寸30/34且无横向溢出；窄屏菜单到下载页导航成功。浏览器实际请求favicon返回200、67982字节，SHA256与原图一致。页头截图已观察图标展示；页脚截图捕获为空白，不能据截图宣称页脚像素验收通过，此处页脚结论限真实DOM加载/几何检查与原源码字节一致。既有菜单Escape焦点P2未修，未扩大为完整键盘、线上、账号或原生设备验收。该轮是作者自测，未转称独立复验；历史文字降级独立验收不适用于新输入。

再次只读确认共享config哈希未变且非bare；当前master推进后的合并预检无冲突。提交前 `git diff --check` 通过，归档严格校验仍36/47、11项因未完成失败，未完成总数现为26（本批21＋历史5）。本节在正常提交前记录；新提交完整verify必须由本次正常push的原pre-push执行，准确退出状态和最终PR head另以PR检查及交接为准，不沿用9f71609c的旧运行结果。原ENOENT偶发失败未解释及SIGPIPE历史边界保留。
