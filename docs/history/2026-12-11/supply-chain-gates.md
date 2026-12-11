# 供应链门禁接入（2026-12-11）

源码基线 `7b05b860ae3045c7b4fd398b87bb838aecc59231`，工作树包含本轮未提交改动。目标是把 `ENGINEERING.md` 已要求、但 `.github` 尚未接入的 secret scan、SBOM 和构建证明补进 CI／发布流程。

## 交付

- `.gitleaks.toml`：沿用默认规则；只对确定性测试向量和固定 AVD 名称做精确白名单，没有放行整个目录。
- `ci.yml`：新增 `secrets` job，`pull_request`、`merge_group`、`push` 和手动触发都会扫描；`required` 明确要求它成功。
- `release-publish.yml`：
  - `secrets` job 对精确发布源码的完整历史再扫描一次。
  - `sbom` job 用锁定 `syft v1.57.2` 生成 SPDX JSON，作为 `sbom.spdx.json` 发布资产。
  - `publish` job 通过 `actions/attest-build-provenance` 为五个平台归档生成构建证明。
  - Release 资产增加 `THIRD_PARTY_NOTICES.md`；桌面与 status 包内原本已带该文件。
- `tooling/test/supply-chain.test.mjs`：锁定 CI 必需门禁、SBOM／证明／NOTICE 上传和 action commit pin。

## 本地验证

| 检查                                             | 结果                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `gitleaks 8.30.1 git .` 全历史                   | 574 commits、39.1 MB，`no leaks found`                                             |
| 同一工具最近 20 commits                          | `no leaks found`                                                                   |
| `actionlint 1.7.12` 两个工作流                   | 无输出，退出 0                                                                     |
| `node --test tooling/test/supply-chain.test.mjs` | 4 passed                                                                           |
| `syft 1.57.2` 扫描 `git archive HEAD`            | SPDX-2.3，4989 packages（npm 2064、cargo 2407、GitHub 96、Go 361、Maven 4），11 MB |

工作树首次直接扫描会包含 `artifacts/`、`target/` 等未跟踪产物并产生大量误报；发布门禁按 git 提交范围扫描，本地验证据此改为 `git` 模式和干净导出。

## 限制

- 工作流尚未在 GitHub Actions 实跑；本地只验证了配置、action pin、扫描结果和 SBOM 生成。
- `THIRD_PARTY_NOTICES.md` 仍只覆盖已核对的图标包与 Longbridge 组件，不等于 4989 个依赖的完整许可证汇总；完整 NOTICE 仍需按发布范围生成和审查。
- 仓库根已跟踪 MIT `LICENSE`，不再将项目许可证文件列为缺口；第三方依赖的许可证义务仍需按发布范围核对。
