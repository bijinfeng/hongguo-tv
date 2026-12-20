# Tasks

## 1. Core storage and playback accounting

- [x] 1.1 Implement owner-scoped, versioned local statistics storage with daily totals, type/genre buckets, 366-day pruning and atomic writes; verify restart, corruption, retention and history isolation with Rust tests.
- [x] 1.2 Implement bounded idempotent batches, reset revision fencing and actual advancing playback collector across pause, buffering, seeking, background and owner changes; verify duplicate, lost-response and lifecycle tests.

## 2. Contracts and transports

- [x] 2.1 Add strict statistics DTOs and GET/POST/DELETE HTTP and native routes with owner/epoch validation and sanitized errors; regenerate OpenAPI/TypeScript and verify `codegen --check` plus parity tests.
- [x] 2.2 Add core-client validation and an explicit batch recovery API that never infers duration from history or silently reposts an uncertain batch; verify malformed dates, integers, genres, scope and reset responses.

## 3. Shared app and UI

- [x] 3.1 Connect the real Player activity stream to the statistics controller while preserving the existing history writer and shutdown drain; verify no progress-only, paused, background or seek-only samples count.
- [x] 3.2 Add the shared History statistics entry/page with summary periods, type/genre data, loading/empty/error/retry states and reset confirmation; verify desktop/TV shared semantics, focus restoration, light/dark and large text constraints.

## 4. Review and delivery

- [x] 4.1 Complete functional and UI source review, fix confirmed issues, run targeted checks and frozen full `pnpm verify`; retain any real-data or host gaps.
- [x] 4.2 Use the formal harness/Desktop/TV entries with real playback to observe accumulation, restart recovery and reset without deleting history; retain de-identified evidence and leave unsupported hosts unchecked.
  - 2026-12-20 工作区（基线 `a2cc77cde`）：正式 Web harness 入口经真实 Rust API 与真实 Hema 上游播放 `cargo xtask host live-history web --anonymous-live --provider hema` 通过（`artifacts/live-history/2026-12-20T11-29-04-354Z`，light/dark 两轮：首播累计 `36,896/36,899ms`，两次播放 `78,780/78,785ms`，Rust API 重启后统计与历史保持不变，重置后统计 `0` 且两条历史条目保留；真实播放、暂停／续播、重启续播与重置均经 UI 与 API 核对，无播放失败与清理错误）。修复了 Web 开发 API CORS 未允许 `DELETE`（重置在浏览器被拦截）、真实浏览器小数时间戳导致统计批次非整数毫秒（`watch-statistics.ts` 与新增回归）。限制：Desktop native 与 Android TV 的真实播放统计未在本轮观察（macOS 锁屏；TV 仅 fixture 浏览验收），按任务要求保留未验。
- [x] 4.3 Update feature ledger and history evidence, run hooks, stage only this batch and create a focused local commit without pushing.
