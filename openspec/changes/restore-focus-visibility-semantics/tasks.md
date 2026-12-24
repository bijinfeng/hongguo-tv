# Tasks

## 1. Shared visibility model

- [x] 1.1 在 `packages/app/src` 增加共享可见性谓词，明确 `active`/`inactive`/`background`、窗口焦点、页面/owner 所有权的语义；用 `rg` 审计全仓 `lifecycle() === 'active'` 与 `lifecycle() !== 'active'` 并标注每个保留点的理由；补纯函数单测覆盖三态，验证 `cargo xtask ui test --target all --filter lifecycle` 通过。
- [x] 1.2 为可见性/焦点分离补共享行为测试，覆盖 active 失焦、可见 inactive、真实 background、离页和 owner 切换五种边界；验证测试失败信息能区分“失焦不应取消”与“离页仍应取消”。

## 2. Accepted Work, Login and Observers

- [x] 2.1 更新 `store.ts` 和 `follow-state.ts`、`reservation-state.ts`、`notifications-state.ts`，把读取活跃条件与写入所有权拆开：`inactive`/`background` 不清空或作废已接受 mutation，不把 pending 改成 `unknown`；离页、owner 切换和显式取消保持原有失效语义；补状态测试并验证 `cargo xtask ui test --target all --filter following`、`--filter reservations`、`--filter notifications` 通过。
- [x] 2.2 更新 `library-state.ts` 与 `account-library-observer.ts`，让可见 inactive 继续观察和轮询，真实 background 可暂停可选观察/轮询但不损伤已接受写入；补状态测试并验证 `cargo xtask ui test --target all --filter library` 通过。
- [x] 2.3 更新 `pages/account/page-state.ts`、`settings/account.tsx` 与 `account-state.ts` 的活跃边界：二维码/手机登录在 inactive 和 background 保持有效，直到显式取消、方法/流程替换、离页或到期；更新现有“background 取消”断言并验证 `cargo xtask ui test --target all --filter account` 通过。
- [x] 2.4 更新 `pages/detail/state.ts`、`pages/detail/feedback.tsx`、`pages/player/PlayerActions.tsx`、`DetailExtras.tsx`、`pages/Calendar.tsx`、桌面/TV 详情和 `pages/actor/state.ts`，移除动作可用性、资源身份和已完成内容对窗口焦点的依赖；补详情、演员和动作测试并验证 `cargo xtask ui test --target all --filter detail`、`--filter actor` 通过。
- [x] 2.5 更新 `navigation-policy.ts`、`desktop/navigation.ts`、`tv/navigation.ts` 的 suggestions 活跃条件：inactive 保留当前建议/读取，真实 background、离页、dismissal 或新输入才取消；补搜索建议与导航策略测试并验证 `cargo xtask ui test --target all --filter suggestion` 通过。
- [x] 2.6 拆分 `business-row.ts` 的完成所有权与焦点所有权：mutation 完成和布局测量不受 inactive 影响，排队焦点只在 active 且 intent/visit/scope 仍有效时执行；更新历史、追更、预约、通知列表测试并验证 `cargo xtask ui test --target all --filter history`、`--filter focus` 通过。

## 3. Player and Statistics

- [x] 3.1 改造 `pages/Player.tsx` 与桌面窗口端口：`inactive` 保持媒体、位置、lease 和诊断会话；真实 `background` 或离页仍暂停/保存/释放；使用窗口 focused/mode 状态区分 macOS 全屏过渡，更新或替换 `playbackForeground()` 的旧语义；补应用与播放器生命周期测试并验证 `cargo xtask ui test --target all --filter player` 通过。
- [x] 3.2 更新 `running()`、进度、观看统计、播放器身份和自动续季边界：可见 inactive 中实际前进的播放继续计入统计；自动下一季仍只允许 `active`；更新 `watch-statistics` 与 `seasons` 回归并验证 `cargo xtask ui test --target all --filter statistics`、`--filter seasons` 通过。
- [x] 3.3 更新 `docs/FEATURES.md` 与 `docs/feature-ledger.md`，记录三态可见性、失焦不取消、真实后台仍暂停及仍覆盖不到的宿主边界；用 `rg` 复核文档与实现一致。

## 4. Integration and Acceptance

- [x] 4.1 运行跨层检查：`cargo fmt --check`、`cargo xtask check`（默认全部目标）、`cargo xtask ui test --target all`、`cargo xtask i18n check` 与 `openspec validate restore-focus-visibility-semantics --strict`，确认全部通过且没有新增后台播放行为。
- [ ] 4.2 用正式桌面入口和 Android TV AVD 验收：切换窗口不取消登录/写入/动作和播放；真正最小化/隐藏才按默认暂停并释放；macOS 全屏进入/退出不误停播；按实际宿主记录结果与未验限制到 `docs/feature-ledger.md`。
- [x] 4.3 逐条核对 spec 场景与实现，确认只有焦点恢复/快捷键/自动下一季仍依赖 active，且所有 accepted write、登录和观察行为在 `inactive` 下通过回归；确认没有把后台播放开关混进本变更。

工程验证已在 `5681c083` 完整通过（rebase 后为 `ff34d6566`）；4.2 保留未勾选，macOS 锁屏边界见 `docs/feature-ledger.md`。2026-12-24 已补充 API34 arm64 Android TV AVD 正式 Native 真实播放、后台停钟、历史和重启续播证据，修复的是旧宿主验收用例对来源前缀的断言兼容；不改变产品行为，不替代尚未完成的桌面失焦／隐藏／全屏与独立验收。

## Workflow follow-up

- 完成评审与真实验收后，按项目流程归档该变更；`add-background-playback` 必须在本变更之后实施。
