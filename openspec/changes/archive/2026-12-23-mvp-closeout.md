# MVP OpenSpec 生命周期归档记录

2026-12-24官网纠正：按用户要求恢复原有页头、页脚及favicon图标，撤回专为文字降级新增的禁图标检查和PRODUCT限制。0.3原任务文字保留并恢复未勾选；最终9项归档 **173/194、21项未完成**，官网 **49/55**，历史 **113/118、5项未完成**。以下“第三轮174/194、20项”等为当时已撤回分支的历史快照，不是最终交付；归档数仍为9，不重开生命周期，也不推断法律授权或部署。最终源码与验证见[交付记录](./2026-12-24-pr-delivery.md)。

2026-12-24交付补充：本文保留首轮至复验的历史基线；最新主线已包含另外两项其他群active changes，原样保留。最新提交、验证及草稿PR状态见[交付记录](./2026-12-24-pr-delivery.md)，不能用此前active0推断当前全仓状态。

2026-12-23，按用户“项目已经完成 MVP，尚未归档的任务都给归档”的明确授权，关闭全部 9 个活跃 change 的生命周期。首轮保留 172/195 的原始状态；第二轮删除 1 项已被替代的重复任务、凭直接发布证据补记 1 项完成，为 **173/194，21 项未完成**；第三轮按“剩下的能完成的都完成”授权，实现官网 0.3 的未授权降级分支并验证，当前为 **174/194，20 项未完成**，没有把取消或品牌降级写成已确认授权。另有 2 个历史归档的 5 项未完成任务单独复核并保持开放，不属本轮 21 项范围。逐项原文、分类、源码／真实证据、用户影响和最小完成条件见[复核报告](./2026-12-23-task-review.md)，第三轮逐项最终状态与交接见[实施与验证报告](./2026-12-23-task-completion.md)。当前产品状态继续由[功能台账](../../../docs/feature-ledger.md)负责，归档仍不代表真实流程全部验收；第三轮改动只在工作区，未重新发布。

## 基线、规则与范围

- 最初主仓库 `$MAIN_CHECKOUT`：`master`，HEAD `38e27ede5b2a2149f995bbff7aea11aefdcd15ac`，工作区干净，落后已知 `origin/master` 一个提交。
- 实施工作区 `$WORKTREE`：`bijinfeng/dartfish`，HEAD `d28832ad1267918c8aefe09e02f153e0ac8fae6d`，开始时干净。`git fetch origin master` 后确认该 HEAD 等于当前主线 `origin/master`，不存在额外分支提交，无需创建分支或变更基线。
- 最终核对时，主仓库 reflog 显示由并发操作者 `pull: Fast-forward` 到 `d28832ad1267918c8aefe09e02f153e0ac8fae6d`，仍干净；本任务没有在主仓库写文件。实施工作区 HEAD 未变化，其分支被外部并发操作从 `bijinfeng/dartfish` 重命名为 `bijinfeng/chore-archive-openspec-changes`（由 HEAD reflog 确认，本实施者未执行分支重命名）。以下全部改动仅存在于 dartfish 的未提交工作区，未合入 master。
- 未复用产品评估工作区。没有提交、推送、PR、合并、部署或产品运行，也没有媒体解密或密码分析工作。
- 逐级核对了根目录至两个仓库的实际 `AGENTS.md`：祖先目录无额外文件，两个根 `AGENTS.md` 一致；`openspec/` 与本次相关 `docs/` 下无更深 AGENTS，`packages/ui/AGENTS.md` 不适用。本次还遵循用户提供的体验规则与本机 RTK.md。
- 使用仓库 `.agents/skills/openspec-archive-change/SKILL.md` 与 `openspec-sync-specs/SKILL.md`；CLI 为本机 `openspec` 2.0.0，`openspec list --json` 确认 nearest repo root 为 dartfish，无独立 store。9 项均为 `spec-driven`，proposal／specs／design／tasks artifact 均 done，但这不代表任务完成。逐项读取了 status、archive instructions、spec instructions，未配置额外 context／operation guidance／rules。
- `docs/ENGINEERING.md` 的通常规则是满足完成条件再归档，历史 embed-native-core 任务还写有不归档限制；本次用户更具体地授权全部归档并保留未完成状态，因此只关闭生命周期，不更改验收结论，也不扩大到实现或发行。OpenSpec 文档整理按仓库规则不重跑产品构建。

## 归档前清单与最终目录

下表保留归档前 `openspec list --json` 的完成数与第二轮清理后的历史统计；第三轮只将官网 0.3 的未授权分支补记完成，官网变为 **50/55（余 0.4、7.3、7.4、8.1、8.3）**，其他行不变。原状态已按明确证据清理，不宣称所有勾选标记未变。最终目录均位于 `openspec/changes/archive/`。

| 归档前 active change | 原完成／总数 | 当前完成／总数 | 当前未完成项 | 归档前 delta 同步状态 | 最终目录 |
| --- | --- | --- | --- | --- | --- |
| embed-native-core | 8/9 | 8/9 | 3.2 | native-core-session 主规范缺失；账号早期范围需对齐后续能力 | [2026-12-23-embed-native-core](./2026-12-23-embed-native-core/) |
| wire-guest-history-management | 12/13 | 12/13 | 4.2 | guest-history-management 主规范缺失 | [2026-12-23-wire-guest-history-management](./2026-12-23-wire-guest-history-management/) |
| migrate-account-library-sync | 17/19 | 17/19 | 7.2、7.3 | account-library-sync、guest-history-import、library-favorites 主规范缺失 | [2026-12-23-migrate-account-library-sync](./2026-12-23-migrate-account-library-sync/) |
| migrate-account-follow | 15/16 | 15/16 | 5.4 | account-follow 主规范缺失；旧 reference 协议表述已过期 | [2026-12-23-migrate-account-follow](./2026-12-23-migrate-account-follow/) |
| migrate-account-reservations | 10/12 | 10/12 | 4.2、4.4 | account-reservations 主规范缺失 | [2026-12-23-migrate-account-reservations](./2026-12-23-migrate-account-reservations/) |
| migrate-account-notifications | 14/15 | 14/15 | 4.3 | account-update-notifications 主规范缺失，delta 缺 Purpose | [2026-12-23-migrate-account-notifications](./2026-12-23-migrate-account-notifications/) |
| compose-tv-v4-from-shared-components | 32/37 | 32/37 | 5.5、6.3、6.4、7.1、8.2 | tv-adaptive-presentation 缺失；ranking-browsing、search-discovery-surface 尚未同步 | [2026-12-23-compose-tv-v4-from-shared-components](./2026-12-23-compose-tv-v4-from-shared-components/) |
| desktop-window-chrome | 16/19 | 16/18 | 4.4、6.2（5.4 已取消） | desktop-window-chrome 主规范缺失；旧 Linux 无边框／缩放边方案过期 | [2026-12-23-desktop-window-chrome](./2026-12-23-desktop-window-chrome/) |
| add-official-website | 48/55 | 49/55 | 0.3、0.4、7.3、7.4、8.1、8.3（8.2 已补记完成） | official-site、service-status 主规范缺失；状态服务认证与旧 MCP 场景需协调 | [2026-12-23-add-official-website](./2026-12-23-add-official-website/) |

归档前 9 项，归档后 active 为 0；没有因冲突遗留未归档项。每项的完整未完成说明见其 `archive.md`，原 proposal／design／tasks／`.openspec.yaml` 与 delta 一并保留。

## 同步顺序与最终规范

仅使用逐项 status 中 `artifactPaths.specs.existingOutputPaths` 所列的 14 份 delta。9 个 active change 之间没有覆盖同一 capability；按上表顺序先原生基础、游客历史／账号同步、追更／预约，再通知，最后界面与官网。真正需要协调的是与较新主规范和既有实现之间的语义覆盖，已在写入前处理：

1. Linux 标题栏按当前 DesktopShell／TitleBar 源码及原任务 2026-12-17、2026-12-22 追加记录：保留 GTK frame 和系统缩放边、应用自绘窗口按钮、Linux／Web 绘制非交互 1 point 轮廓；没有恢复旧八条缩放命中层。
2. 原生账号范围以已存在 account-session／library-owner-isolation 和后续账号实现为准；不把旧 native delta 写成所有账号操作均不支持。追更协议以当前 provider-hongguo 的验证记录和源码为准，不重新要求已失效的旧 reference wire。
3. TV review surfaces 服从后续 official-ui-foundation，仅覆盖产品组合和生产接线，不恢复通用官方基础组件 Gallery。榜单旧雷达承诺按任务记载的产品取消去除，保留其他旧需求与场景；两个既有 capability 的 Purpose 不变。
4. 官网无状态入口，运维页／JSON 由会话／可选脚本 Basic 认证，健康探针公开、MCP 使用独立 Bearer。新增 service-status 时，同时校正既有 status-agent-observability 的过期“官网访问公开 API”场景，没有让较早 add-status-mcp 的表述覆盖当前边界。
5. 新增通知 delta 的 Purpose；service-status 的原有超长认证正文移部分细节至场景，语义不变。归档前对校正后的全部 active changes 执行严格校验通过后，逐项运行 `openspec archive <name> --yes --json`，使用 CLI 的正常验证与标准规范合并，没有 `--skip-specs` 或 `--no-validate`。

新增 12 份主规范（均为 `openspec/specs/<capability>/spec.md`）：account-follow、account-library-sync、account-reservations、account-update-notifications、desktop-window-chrome、guest-history-import、guest-history-management、library-favorites、native-core-session、official-site、service-status、tv-adaptive-presentation。

更新 3 份既有主规范：ranking-browsing、search-discovery-surface、status-agent-observability。已有标题与 Purpose 保留，delta 未涉及的需求保持原样；新主规范均使用正常 `## Requirements` 结构，无 delta 操作标题或 TBD Purpose。归档后逐块对比，14 份 delta 均与对应主规范一致。

## 验证结果与明确保留的问题

首轮原始 JSON、逐项 status／instructions／archive 结果和当时的文件清单／审计脚本位于忽略目录 `artifacts/openspec-archive-2026-12-23/`；其中任务标记原样保留的审计结论只适用于首轮。清理后的审计、线上发布证据及最终文件清单位于 `artifacts/openspec-task-review-2026-12-23/`，不把忽略目录当作已提交交付。归档旧任务完整性校验的原始基线通过 `git archive HEAD openspec` 读出，未改动主仓库。

| 命令／检查 | 归档前 | 最终／归档时结果 |
| --- | --- | --- |
| `openspec list --json` | 9 项，172/195 任务 | 0 项 active；归档内当前统计为 173/194 |
| `openspec validate --changes --strict --json` | 8/9；官网 service-status 认证正文超过 500 字符 | 校正后、归档前 9/9；归档后 0/0，均退出 0 |
| `openspec validate --specs --strict --json` | 43/44；continue-watching `requirements[1]` 正文过长 | 55/56，退出 1；唯一失败仍是同一原有 continue-watching 警告，未扩展修改该无关规范；本次涉及 15 份主规范全部通过 |
| `openspec archive <name> --yes --json` | 未执行 | 9/9 成功，全部 `specsUpdated: true` |
| `openspec validate --archived --strict --json` | 36/38，退出 1；remove-node-toolchain 4 项、add-pluggable-content-providers 1 项未完成 | 36/47，退出 1；历史 2 项仍有 5 个未完成任务，本次 9 个归档清理后仍有 21 个未完成任务，不伪造补勾以使检查通过 |
| `git diff --check` | 干净基线 | 通过；并核对新文件尾随空格及异常变更 |
| 归档完整性与同步审计 | 保留原始 HEAD、list、status 与 instructions | 首轮移动 9 个目录、保留 50 份原有文件并核对 195 项标记；本轮只取消 desktop 5.4、补记 website 8.2，其他标记不变，14 份 delta／主规范及业务文件保持首轮状态；相对链接、统计和变更范围重新核对 |

`--archived` 的失败来自仍保留的实际未完成／待验／待确认任务，其中历史范围还缺包装器专项集成测试；并非本轮新增格式问题。`--specs --strict` 唯一失败仍是既有 continue-watching 超长正文；当前源码远端 required 另因 macOS rust／titlebar 被取消而失败，不能用清理文档修成全绿。没有其他无法准确归档的冲突，也没有剩余 active change。

## 文件与交付边界

- 移动：上表 9 个 change 目录，50 份原有文件；首轮校正 6 份 delta 与 TV 归档内 3 份 Markdown 的相对链接，本轮另清理 desktop-window-chrome、migrate-account-library-sync、add-official-website 的 3 份 tasks.md；所有 `.openspec.yaml` 原样保留。
- 新增：各目录的 `archive.md` 共 9 份、本记录、[逐项复核报告](./2026-12-23-task-review.md)、12 份新主规范；本轮同步更新了受影响的 3 份 archive.md。
- 更新：上述 3 份既有主规范；[TV 设计文档](../../../docs/design/tv-redesign.md)只将原活跃技术方案链接指向归档路径。本轮按直接线上证据修正[功能台账](../../../docs/feature-ledger.md#官网与状态服务)中的官网发布旧状态，不改其他功能结论。
- 完整最终文件清单及逐项目录映射：本轮忽略证据目录的 `review-audit-result.json`。业务代码、版本、依赖、构建配置与另外 2 个历史归档未修改；未暂存任何文件。
- 当前成果只在 `bijinfeng/chore-archive-openspec-changes` 的未提交工作区，源码基线与最终 HEAD 均为 `d28832ad1267918c8aefe09e02f153e0ac8fae6d`。主仓库同步到相同源码 HEAD 不表示包含这些归档改动，仍需后续明确授权才能集成交付。

第三轮在上述 128 个既有脏路径之外新增并修改与本轮直接相关的官网字标实现、回归、说明与文档；结果、严格校验及未归档边界以[第三轮记录](./2026-12-23-task-completion.md)为准，不能将旧报告的“21 项未完成”或“未修改业务代码”视为最终状态。

独立代码审查复验轮只修根README失效图标引用和证据文档，保留官网纯文字降级及全部归档成果；独立功能验收已按实际输入/产物指纹确认0.3通过，同时保留HEAD既有菜单Escape焦点P2问题，未扩展任务计数。原账号授权、现有真实结果与当前环境/未验覆盖分开记录，不能再用“没有账号授权”概括；本轮检查与完整verify的真实失败见[复验报告](./2026-12-23-review-followup.md)。主范围仍174/194，历史5项不变，未提交、合并或部署。

后续[verify阶段核对及20项用户清单](./2026-12-23-verify-closeout.md)记录了当时一概禁止合成回归的过宽判断；2026-12-24已纠正并完整执行verify，实际失败在既有TV焦点，不冒称完整通过；既有安全门禁及真实预约不重做。公开历史需维护者只读连接/去敏导出，当前401且部署身份未知，先核对已有24h窗口，不自行轮询。仅补辅助证据，任务计数不变，候选源码/站点输入保持原指纹。
