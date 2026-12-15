# Tasks

## 1. App search core

- [x] 1.1 Add the fixed anonymous App search endpoint with registered device identity, full v5 headers, 12-second operation bound and empty-body-only retry.
- [x] 1.2 Normalize `tab_type=11` pages, `video_data` arrays/objects, title fallback, `1004`-only drama filtering, exact string IDs and cross-cell deduplication.
- [x] 1.3 Add the versioned opaque cursor carrying term, `search_id`, `passback` and `next_offset`; reject mismatched terms, nonzero offsets, malformed cursors and non-advancing pages.

## 2. Transport and contracts

- [x] 2.1 Default search to App, keep `source=web` as explicit diagnostics, and accept the cursor through HTTP and native requests.
- [x] 2.2 Regenerate OpenAPI and TypeScript contracts; update HTTP/native tests for the App envelope and invalid cursor paths.

## 3. Shared UI

- [x] 3.1 Request `source=app` for first pages and send only the complete opaque cursor when loading more.
- [x] 3.2 Preserve results on failure, retry the same cursor, deduplicate appended identities, reject non-advancing pages, and cancel stale continuation across query, refresh, navigation and disposal.

## 4. Evidence and closeout

- [x] 4.1 Add synthetic App search fixtures and core, HTTP, native, shared UI and desktop/TV behavior tests.
- [x] 4.2 Run the real anonymous probe and record host, term, page counts, distinct identities and unverified limits in the catalog fixture README.
- [x] 4.3 Document the App protocol references and the existing GPL-3.0 signing boundary in third-party notices.
- [x] 4.4 Run formatting, lint, targeted Clippy, core/HTTP/native tests, full desktop/TV `nsh test`, and targeted Web UI search/continuation suites.
