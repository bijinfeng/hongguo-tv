# Tasks

## 1. 建立边界基线与共享契约

- [x] 1.1 盘点 `packages/app/src` 当前页面、shell、store、控制器、宿主入口和测试的实际依赖，标出共享、Desktop-only、TV-only 与暂时混合文件；提交一份迁移清单，并用 `rg` 与现有 `pnpm lint` 确认清单覆盖当前 39 个端型分支文件。
- [x] 1.2 建立 `packages/app/src/shared`、`packages/app/src/desktop`、`packages/app/src/tv` 的目录和模块导出约定，增加共享模块不得导入目标模块、Desktop／TV 不得互相导入的边界检查；用边界反例测试和 `pnpm lint` 验证违规依赖会失败。
- [x] 1.3 为页面需要的快照、动作、来源恢复、焦点意图和生命周期回调定义共享接口，复用现有 store／controller，不创建第二份账号、片库、搜索或播放器状态；用现有共享状态测试和至少一个 Desktop／TV fixture 验证同一动作产生同一业务结果。
- [x] 1.4 为目标页面保留现有 `testID`、业务 ID、错误文案来源和异步取消契约，补一份迁移期间的稳定选择器清单；用 `pnpm test:tooling` 和相关 app 测试确认旧选择器仍可定位。

## 2. 拆分外壳与路由编排

- [x] 2.1 将 Desktop 标题栏、侧栏、窗口态和页面滚动编排迁入 Desktop 目录，将 TV 安全区、顶部导航、退出确认和遥控入口迁入 TV 目录；保留同一 store 和宿主能力注入，用 Desktop／TV 入口 check 与 build 验证两端均能装配。
- [x] 2.2 将共享 NavStack／路由状态与 Desktop／TV 页面组合分离，确保隐藏页面不会双挂载、重复请求或泄漏焦点；运行 Desktop 与 TV 的导航、返回、来源恢复和页面挂载回归，确认请求归属和 active 判定不变。
- [ ] 2.3 为外壳和路由拆分补齐目标专属布局／输入测试：Desktop 覆盖键鼠、窗口栏、页面滚动；TV 覆盖 DPAD、SafeFrame、返回和焦点起点；分别在 `apps/desktop` 与 `apps/tv` 的 NSH 测试入口执行并记录限制。

## 3. 按页面任务迁移组合 UI

- [ ] 3.1 将 Home、Discover、Search 的 Desktop／TV 页面组合拆开，保留共享搜索、发现、目录状态和分页动作；验证 TV 独立输入／结果滚动与 Desktop 页面滚动、清除、空态、失败、分页和来源恢复各自通过。
- [ ] 3.2 将 Rankings、Calendar、Radar 的页面布局与焦点／滚动策略按目标拆开，保留共享真实身份、筛选状态、分页和来源 Map；运行两端定向回归并确认 `kind:id`、日期游标和表格列身份未改变。
- [ ] 3.3 将 Account、Mine、History、Following、Reservations、Notifications、Settings 的目标组合拆开，复用既有 owner／epoch、写屏障、pending／失败和确认动作；运行账号／片库／设置目标测试，确认 Desktop 堆叠布局与 TV 分类面板互不影响。
- [ ] 3.4 将 Detail、Actor、SeasonPicker、SeasonEpisodes 和 Player 的目标组合拆开，保留同一媒体会话、checkpoint、季身份、来源恢复和逐层返回契约；运行 Desktop 播放回归及 TV 播放／DPAD／焦点回归，未取得真实首帧时按 VALIDATION 记录而不宣称通过。
- [ ] 3.5 每完成一组页面即删除该组旧的 `target` 分支和重复视图树，更新对应功能交接与迁移清单；用 `rg` 确认剩余混合文件均已登记，相关目标 check/build/test 通过后再进入下一组。

## 4. 实现影响范围选择器

- [x] 4.1 在 `tooling/src/ci-paths.mjs` 中加入共享、Desktop-only、TV-only、工程检查和未知路径分类，覆盖迁移目录、`apps/{desktop,tv}`、共享包、contracts、crates、services、tooling、锁文件、根配置及 Git 范围失败；用 `tooling/test/ci-paths.test.mjs` 覆盖每类路径和未知路径全量回退。
- [x] 4.2 扩展 scope 输出以表达 `rust`、`security`、`desktop`、`tv` 和目标 entry 矩阵，并打印可审查的分类理由；用 fixture Git 仓库测试空范围、首个 push、merge_group、混合目标和选择器自身变更，确认失败时输出完整矩阵。
- [x] 4.3 将边界归属检查与 CI 分类共用同一目录事实来源，避免 `ci-paths.mjs` 维护一套与源码规则不同的路径表；用工具测试验证新增目标目录若未登记会失败或安全回退，而不会静默跳过。

## 5. 让 CI 执行目标级门禁

- [x] 5.1 更新 `.github/workflows/ci.yml` 的 `scope`、`workspace`、`entry`、`security` 和 `required` 依赖，使共享／Rust 影响运行完整 workspace 与适用安全门禁，纯端侧影响只创建对应目标 job；用 workflow 静态检查和 `node tooling/src/cli.mjs ci:jobs` 验证三类选择输出。
- [x] 5.2 为纯 Desktop／TV entry 增加对应目标的 `nsh check`、`nsh build` 和 `nsh test`，共享矩阵继续由 workspace 完成全量 check/build；确认 target-only job 不触碰另一端缓存、产物或命令，并用缓存目录断言验证目标路径。
- [x] 5.3 保持 `checks` 无条件运行，更新 required gate 使“选择成功、选中 job 成功、未选中 job 为 skipped”成为硬条件；用 `tooling/test/ci-gate.test.mjs` 覆盖缺 job、取消、失败、错误 scope 和多目标混合提交。
- [x] 5.4 为 scope 输出和 workflow matrix 增加 merge queue／push／pull request 的回归 fixture，确认 PR 可缩减 Windows 行而合并后的 push 仍恢复要求的兼容性矩阵；用现有 `entryMatrix` 测试和 CI 配置审查验证。

## 6. 更新工程文档与验收证据

- [x] 6.1 更新 `docs/ARCHITECTURE.md`、`docs/ENGINEERING.md` 和相关包 README，明确“共享逻辑与基础控件、分端页面编排、未知路径全量回退、目标级 CI”的唯一规则；用链接检查和 `openspec validate --strict` 验证文档与 change 一致。
- [x] 6.2 更新 `docs/VALIDATION.md` 的门禁矩阵、目标-only 与共享变更证据格式，区分 CI 通过、Web／headless 观察、macOS 真机和 API34 TV 模拟器；用文档格式检查并核对一条 Desktop-only、一条 TV-only、一条共享变更证据。
- [ ] 6.3 在迁移每批目标页面后运行对应目标 check/build/test，在全部迁移完成后运行 `pnpm verify`、`pnpm security` 和完整 OpenSpec 严格校验；记录旧混合文件、真实宿主、账号／媒体流程和物理 TV 限制，不把选择性 CI 结果当作产品功能验收。
- [x] 6.4 完成一次端到端 dry-run：Desktop-only、TV-only、混合目标、共享状态和未知根配置各生成 scope 输出并核对实际 job；将结果、耗时变化和保留的未验证项写入当前验收记录，确认误判只会扩大矩阵而不会少跑。

## Workflow follow-up

- Archive the change only after all tracked implementation and validation tasks pass the repository review requirements.
- After archive, update the main specifications for `target-ui-composition` and `target-scoped-ci` and keep the archived change as the historical implementation record.
