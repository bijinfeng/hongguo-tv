# Working in this repository

NSH TSX + Rust desktop/TV client in a pnpm/Cargo workspace. `packages/app` owns shared business and page state, `packages/ui` owns controls, theme and motion, `apps/*` are thin entries; persistent state belongs in Rust.

Start from [README.md](README.md) and [docs/README.md](docs/README.md); load only the section the task needs.

Acceptance uses the real entry and real data; fixtures cover edges only. A passing API, headless test, preview, or package is not a real user flow; record source, host, data, and unverified limits. Modify and verify in this workspace; preserve unrelated dirty work; do not commit, push, or release without explicit authorization.
