# 登录身份补取凭据一致性修复

2026-12-24交付补充：独立P2源码复验结论继续保留；最新基线、实际源码SHA核验、完整门禁与草稿PR状态见[交付记录](./2026-12-24-pr-delivery.md)，旧冻结清单只对应当时候选。

2026-12-23，dartfish 分支 `bijinfeng/chore-archive-openspec-changes`，HEAD `d28832ad1267918c8aefe09e02f153e0ac8fae6d`，主仓库同HEAD干净master。核对根AGENTS/RTK及账号服务链路，保留前轮139条dirty（含归档/README/站点），仅在账号服务消费方与合成测试、直接证据文档改动；未提交、推送、部署。

## 确认缺陷与最小修复

独立专项报告 `/tmp/dartfish-defensive-review-report.md` 确认P2：`AccountService::advance`登录验证成功后调用生产`read_identity`；UserInfo成功可能刷新该attempt私有client的凭据，随后却保存验证时克隆的`verified.credential`。`service.rs:764`之后改为取同一client的`credential()`，并在原先owner/attempt检查与commit之前使用；UID验证与attempt/alive/owner/epoch/session保存生命周期校验没有放宽，不修改协议、密码学、签名或媒体处理。补取失败仍按原“best effort”保留验证凭据；成功才使用已校验client的新凭据。

## 隔离回归与验证边界

新增`account/tests.rs`末段三项回归，使用真实临时SQLite、原服务锁/提交逻辑和明确loopback合成Passport/API服务器，不访问真实账号、不发短信：

1. 登录后UserInfo成功返回合法新token和cookie，保存的新凭据包含两者，关闭服务后从同目录重开读取同一已刷新凭据。
2. UserInfo失败时保留登录响应验证凭据，不发布失败响应中的token。
3. 身份补取进行中取消尝试，释放响应后旧调用失败且不发布新凭据或改变owner epoch。

相邻既有账号生命周期、owner/attempt隔离及保存失败测试保留。执行命令（限定账号服务合成模块，不运行媒体解密或密码分析用例）：

```sh
cargo test --locked -p hongguo-provider-hongguo --lib --features test-support account::service::tests::login_persists_refreshed_verified_credential_and_reopens_it -- --exact
cargo test --locked -p hongguo-provider-hongguo --lib --features test-support account::service::tests::failed_identity_refresh_keeps_verified_credential -- --exact
cargo test --locked -p hongguo-provider-hongguo --lib --features test-support account::service::tests::cancelled_login_cannot_publish_credential_refreshed_during_identity_read -- --exact
```

实际结果与最终指纹见本报告下节及目录 `artifacts/openspec-login-refresh-2026-12-23/`；不运行完整verify或整包测试，不把定向结果冒充全门禁。业务源码已变化，前轮802源码指纹和前轮111项所测候选不自动代表本次最终候选；只对本次受影响服务重新做安全定向验证及格式/diff检查。站点23输入未改，独立验收范围仍只覆盖原站点版本。

## 7.3与风险边界

独立审查已实际执行并确认P2，不是仅安排角色。原独立审查者随后只读复验本报告对应142 dirty候选，确认当前发现范围内实质解决、P2可关闭且没有新阻塞；两道复核证实仍有效attempt/owner围栏内保存已验证client的合法刷新值，新增3项与既有2项回归职责明确。该复核没有运行测试，测试结果仍是实施者定向自测；7.3不补勾、不关闭，因为实际业务UI原始证据及完整verify仍未闭合，不能将P2关闭等同整项完成。sync轮次成功拉取刷新后在后续失败路径不保存新凭据仍为未实测风险，本轮无依据将其扩为第二项重构或声称已修复；也没有新真实账号写入或独立功能验收结论。

独立复核记录 `/tmp/dartfish-p2-recheck.json`：HEAD不变、142 dirty，服务最终SHA256 `c9044a2da4e6bfced8c49ec40dd78c3544ce406c66c8c2ee17d95285d415870d`，测试最终SHA256 `60d315d17e4ab892d2f3c8e5448fa89f3e64f4768652ba238b6d7b0859d150c4`；旧802源码集合此时仅上述两份因本次修复变化，独立复核完整聚合及逐路径值以该原始JSON为准。旧802聚合仅代表修复前候选，不再为最终源码背书。

## 实际结果与最终候选

上述三条新定向回归全部1 passed/0 failed；另精确运行既有`stale_scope_cannot_start_login_cancel_a_replacement_or_logout`、`owner_switches_preserve_separate_libraries_and_expire_prior_generations`各1通过，验证起始/取消围栏和A/B/A切换。只执行这些明确安全测试（243项被过滤），未运行整包、媒体或完整verify；rustfmt检查与git diff --check通过。最终dirty逐路径SHA256、源码变化清单、站点23输入对独立验收指纹的比较及本轮差异见忽略证据目录的`final-audit.json`、`final-files.json`、`source.diff`。先前138/139路径均保留，仅新增账号服务与测试修改及本报告/关联证据文档；站点输入不变不表示新账号代码已被站点独立验收。

library 7.3 的候选证据快照已只读采集：`artifacts/openspec-library-candidate-freeze-2026-12-23/capture.py`枚举当前HEAD的已跟踪及未忽略新文件（含已删除路径的缺失状态），记录权限、字节数和内容SHA256；初次采集与随后无写入复算一致，完整逐路径清单/聚合在 provenance同目录`manifest.json`。这是可审查候选的证据，不锁定工作区、不代替完整verify或审批，也不把归档/README文档变化当作产品功能验收。独立复核确认的是P2及当时142 dirty；文档后续更新仅同步结论，产品源码SHA保持上列一致。7.3剩余实际可做部分已做；最短解除条件为补齐真实业务UI原始证据，并在保持正常合成离线功能回归、解决当前TV焦点门禁后由负责人对冻结候选运行完整verify、security（仅依赖变化需重跑）并整理未验项。本机无可用新原生/真实账号证据，不能通过安全文档或合成测试补齐。
