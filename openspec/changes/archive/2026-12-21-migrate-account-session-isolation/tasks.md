# Tasks

## 1. Owner and protocol core

- [x] 1.1 Add persistent account owner identity and write-session invalidation; verify guest compatibility, independent reopen, wrong owner and A-to-B-to-A regressions with focused Rust tests.
- [x] 1.2 Port registered-device, domestic/international signatures and Passport protocol methods; verify fixed reference vectors and loopback transport/identity failures without sending real SMS.
- [x] 1.3 Implement bounded cancellable attempts, cooldown, QR/phone/MFA state and credential persistence; verify late cancellation, expiry, failed save, restart and logout boundaries in Rust tests and document module API.

## 2. Shared production integration

- [x] 2.1 Generate Rust-owned account DTOs and wire HTTP/native state/command routes and active library selection; verify transport parity, origin restrictions and `pnpm codegen --check`.
- [x] 2.2 Support owner-specific TSX writers and atomic transitions with checkpoint draining; verify old reads/receipts, unresolved writes and lost-command reconciliation regressions.
- [x] 2.3 Replace compatibility account page with shared QR/phone/MFA/logout states; verify cancellation, cooldown, keyboard/DPAD, light/dark and platform forms with check/build and focused tests; keep usage and motion inventory current.

## 3. Real flow and batch closure

- [x] 3.1 Perform authorized real login, app restart, independent viewing history and logout-to-guest flows through formal entrances; preserve failures and distinguish untested phone/MFA/platform branches.
  - 2026-12-21：真实登录与重启保留证据：TV API34 原生 debug 包（`b7d577d` + 工作区）由用户完成真实登录，`artifacts/tv-visual/real-account/summary.json` 记录 `user_completed_login=true`、`identity_and_sync_visible=true`、`login_retained_after_force_stop=true`、`login_retained_after_emulator_cold_boot=true`；macOS 真实账号登录／收藏／同步局部观察见功能台账 2026-12-09。独立历史与退出恢复游客（2026-12-21，当前工作区 `2d3c73e60` + Web harness 正式桌面入口、保留账号真实 core-api）：退出前 21 条历史／1 条收藏仅属账号；UI 退出后 `logged_in=false`、session payload 清空、游客历史为空且不显示账号记录；停止 core-api 恢复预先保存的凭证后重登，账号 21 条历史与 1 条收藏完整恢复；证据 `artifacts/real-account/{logout-guest-account,logout-guest-history,relogin-history}.png` 与 `manifest.json`（截图已脱敏，临时凭证备份已删除）。未验分支：真实手机号／MFA 短信登录（未发送真实短信）、当前 Android TV AVD 已登录宿主（AVD 已退出，历史证据来自旧包）、macOS 原生当前工作区（锁屏）；本轮退出／重登路径无失败。
- [x] 3.2 Independently review functional/security changes and actual-host UI evidence, run one complete verify on stable batch source, then record actual results and make focused local commits without pushing or releasing.
