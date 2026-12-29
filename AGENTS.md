# Working in this repository

NSH TSX + Rust Desktop/TV/Mobile clients in a Cargo workspace. `packages/app` owns business state and target-owned page composition, `packages/ui` owns controls, theme and motion, `apps/*` are thin entries; persistent state belongs in Rust. Product engineering uses `cargo xtask` only; Node/pnpm are isolated to `apps/site` and `services/status/web`.

Share business semantics, not product interaction owners. Each target owns its page tree, navigation presentation, input/focus, scrolling and overlay lifecycle. A `shared` path, a target flag or a renderer dictionary does not make target-specific UI neutral. Preserve one business/session owner; a little repeated JSX is preferable to a universal multi-target page. See package instructions and [architecture](docs/ARCHITECTURE.md#目录与依赖).

Start from [README.md](README.md) and [docs/README.md](docs/README.md); load only the section the task needs.

Acceptance uses the real entry and real data; fixtures cover edges only. A passing API, headless test, preview, or package is not a real user flow; record source, host, data, and unverified limits. Modify and verify in this workspace; preserve unrelated dirty work; do not commit, push, or release without explicit authorization.
