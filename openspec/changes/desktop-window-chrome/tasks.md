# Tasks

## 1. Window configuration

- [x] 1.1 Add `window.titleBar: { style: "hidden", height: 48 }` to `apps/desktop/nsh.json` and verify `pnpm check` still passes for the desktop target with the generated `.nsh/types` unchanged.
- [x] 1.2 Confirm the first rendered frame has no system title bar by running the desktop dev host and observing window creation, recording the host and platform observed.

  Confirmed on Ubuntu GNOME (Wayland) with `GDK_BACKEND=x11`, Yaru, `button-layout=:minimize,maximize,close`. The window reports no `_NET_FRAME_EXTENTS` from the window manager and `_GTK_FRAME_EXTENTS = 12,12,12,12` from GTK, and its 1180×780 content measures 1204×804: 12 points of CSD shadow on each edge and no strip above the content, so the frame the app drew is the top of the window. The system title bar never appears, and the frame is kept, so Linux keeps its CSD corners and shadow.

## 2. Shell composition

- [x] 2.1 Add `packages/app/src/shell/TitleBar.tsx`: read `isAvailable` and `titleBar()`, apply the shared drag row, reserve `left`/`right` plus the shared inline padding, take the 48 height from a single constant, and skip window behaviour on web; verify with a component test that zero-reported areas produce no extra padding and that web rendering does not set `windowDrag`.

  Superseded 2026-12-08: the Web host now shares the Linux custom-control row (`platform.os === "linux" || platform.os === "web"`) so the app-drawn buttons stay visible without a native host; the earlier "skip window behaviour on web" reading no longer holds. Web still has no window, so the drag/control markers have no window to act on. See section 5.
- [x] 2.2 Reduce `Topbar.tsx` to the content row (brand, page crumb, search, account) without its own height or platform inset; verify the search field keeps its accessible name and the account action stays reachable.
- [x] 2.3 Rewrite `DesktopShell.tsx` to compose `TitleBar`, the two-column body and the existing pages, keeping the current `cinema()` rule for collapse; verify fullscreen and cinema states collapse the bar to a drag strip and restore on exit.
- [x] 2.4 Remove the brand block from `Sidebar.tsx` so navigation starts under the bar; verify the 176 rail keeps its width, its pulse on navigation focus, and that no vertical dead row remains.
- [x] 2.5 Update `packages/app/src/pages/player/layout.ts` chrome constant to the new bar height and verify `pictureHeight()` keeps a whole first screen at 1180×780 and 1440×1000.

## 3. Design sources

- [x] 3.1 Update the `DESIGN.md` Layout table row for the desktop shell so the recorded side rail, bar height and search width match the implementation, and verify the documented values against `TitleBar.tsx` and `Sidebar.tsx`.
- [x] 3.2 Update `design/prototype/visual-redesign-real/desktop.html` and its `assets/theater.css` `.topbar` geometry to the new bar so the prototype still matches the product shell; verify by opening the prototype at 1180×780 and 1440×1000.

  Superseded 2026-11-26: the browser prototype was removed. It kept its own variable table, so the same token names resolved to different values and every sync task like this one had to be repeated by hand. The visual contract is now `DESIGN.md` plus the product code, with token-owned geometry asserted by `packages/app/test/layout-contract.tsx` against the real app. This task's record stands as what was done at the time; there is no prototype left to sync.

## 4. Verification

- [x] 4.1 Run `pnpm check` and `pnpm build` for the desktop and web targets and verify both pass, keeping any failure output rather than skipping a target.
- [x] 4.2 Run `pnpm test` and the desktop app tests, and verify no regression in shell, navigation or player assertions; record any pre-existing failure separately instead of attributing it to this change.
- [x] 4.3 Observe the Linux desktop host with real window controls in both `gtk-decoration-layout` sides, light and dark, focused and unfocused, maximized and fullscreen, and record what was seen with the platform noted.

  Partly done on Ubuntu GNOME (Wayland) with `GDK_BACKEND=x11`, Yaru light, `button-layout=:minimize,maximize,close`:

  - No system title bar: `_NET_FRAME_EXTENTS` absent while `_GTK_FRAME_EXTENTS = 12,12,12,12`, and a 1180×780 content window measures 1204×804 — exactly the 12-point CSD shadow on each side and nothing above. Frame is kept, so the Linux CSD corners and shadow survive as designed.
  - The window title is `红果`: `nsh.json` had no `window.title`, so the taskbar and window switcher showed `nsh`. Adding `window.title` fixed it.
  - The bar's bottom border is gone. It was drawn as `border` `#e8e9e9` across the window, which the surface-ladder rule forbids and which read as a hard rule in the host; the bar now shares the rail's `card` surface with no line.

  **Open defect, light theme only: the GTK window controls are invisible.** Measured at pixel level rather than by eye, the three glyphs are pure white `#ffffff` with no background target, on a `#f9f9f9` bar — **1.05:1**, or 1.0:1 on a white bar. In dark they are `#b3b4b4` on `#101111`, **9.1:1**, each inside a filled circular target. The app's own text in the same screenshot is `#171717` at full strength, which rules out the window's focused/unfocused dimming: only the platform's controls are miscoloured. `nsh-platform-linux`'s `chrome.rs::apply_title_bar` sets margins and the decoration layout and never a colour or CSS class, so the buttons take the GTK theme's header-bar foreground; the app cannot correct it from TSX. Reported upstream as [longbridge/nsh#3381](https://github.com/longbridge/nsh/issues/3381) with a minimal `nsh init --template ts` project that reproduces it; fix PR [#3399](https://github.com/longbridge/nsh/pull/3399) is on `main` but **not in 0.7.2**, and the issue shows CLOSED only because that PR merged. (Earlier notes in this task said "2.2:1" and "8.4:1"; those came from sampling anti-aliased edges instead of glyph cores and are superseded.)

  An earlier reading of "Minimize is missing" was wrong: the minimal repro draws all three `− □ ×`, and in the product window the account icon happens to overlap the Minimize position.

  Observed: light and dark appearance, with the buttons on the right. Not observed: window focused versus unfocused, maximized, fullscreen. The left-side case is out of scope by product decision — Windows and Linux keep controls on the right, macOS on the left — so the original task's "both sides" wording reads as macOS-left plus Windows/Linux-right.

  Superseded 2026-12-08: the native GTK controls cannot be sized by the app at all — `titleBar.height` only moves them, they carry no size request, and the one horizontal inset is a hard-coded `MARGIN = 6` ([longbridge/nsh#4927](https://github.com/longbridge/nsh/issues/4927), closed Done with the official position that no measurement API will be added; `controlsOffset` is a no-op on Linux and `captionButtons` is Windows-only). Linux therefore leaves the native-control path: the window is now frameless with app-drawn controls and resize edges (section 5). The observations above stand as the evidence that led to the decision.

  2026-12-09 re-observation on the same host, now with the app-drawn controls (section 5). A real host test held a fresh window open and the states were driven through the window manager (EWMH `wmctrl`) while the test read the app's own state from inside:

  - `normal` 1180×780 → `maximized` 1863×1048: `mode` `maximized`, and both the eight resize handles and the control row stay laid out.
  - → `fullScreen` 1920×1080: `mode` `fullScreen`, and the resize handles and the control row are **absent** — the bar collapses to a drag strip, as designed in 2.3.
  - `state().focused` reads `true` while the window is active. The app-drawn controls take their colour from theme tokens and have no window-focus branch (`packages/app/src/desktop` has none), so the light/dark contrast no longer depends on the host's header-bar foreground, which is what made the native controls invisible in light.
  - The window reports neither `_NET_FRAME_EXTENTS` nor `_GTK_FRAME_EXTENTS`; the X window measures exactly the 1180×780 content, so the CSD frame is gone and resize is app-owned (see 5.2, 5.3).

  Left-side decoration layout stays out of scope by product decision. Not exercised on this host: a real pointer press on the controls or a drag of a resize handle — no tool here can inject pointer input into the app (see 5.1).
- [ ] 4.4 Leave macOS and Windows as implemented-pending-real-acceptance until observed on real machines, recording the specific unverified items: traffic-light vertical centring, caption button hit areas, Snap layout hover, and double-click behaviour.

  Still unverified: this machine is Linux only, `pnpm ui:host:desktop` requires `nsh-macos-host` (absent), and there is no Windows host. macOS traffic-light centring in 48, Windows caption hit areas, Snap layout hover and double-click on either platform remain implemented-pending-real-acceptance. The bar is gated on `isAvailable && windowState() !== null`, so a headless host never exercises the native bar; the app suites pass 257/257 desktop, 174/174 web and 180 with 2 skipped on tv, covering the content row and both themes but none of the window behaviour.

  A separate NSH 0.7.0 defect limits what this host can show: Linux reports `lifecycle()` as `background` for the whole run (upstream [#3239](https://github.com/longbridge/nsh/issues/3239), fixed by [#3252](https://github.com/longbridge/nsh/pull/3252) on `main` but **not in 0.7.1 nor 0.7.2**), so every data page stays on its skeleton and cannot be visually accepted on this platform until the fix ships. Verified unrelated to the title bar: removing `titleBar` from `nsh.json` leaves `lifecycle` at `background`, and the same value appears under both X11 and Wayland. See the project's feature ledger for the full trace.

## 5. Linux frameless controls

- [x] 5.1 In `packages/app/src/desktop/TitleBar.tsx`, draw the app's own minimize / maximize / close buttons at the end of the bar on Linux, each marked `desktop={{ windowControl }}` and drawn from the `nsh-icon-lucide` constants (`Minus`, `Square`, `X`); verify each press reaches the platform's window-button handling and the icons come from the fixed Lucide set.

  Drawn and marked; the Web host (`pnpm ui:test`, `registerTitleBarTests`) asserts `id:window-controls` is present in both themes, and the icons come from the `nsh-icon-lucide` constants (`Minus`, `Square`, `X`). On the real Linux host the row lays out at 136×32 with three 32×32 targets (see 5.3). The press itself is still pending: `nsh test --target linux` drives views through `input::simulate`, which never routes the platform window path, and a synthetic XTest pointer (`xdotool`) is not delivered to the app on this GNOME/Wayland (XWayland) session. Confirmed with the pointer over the app window (`xdotool getmouselocation` reports the app's window and `_NET_ACTIVE_WINDOW` switches to it): repeated clicks on the drawn Maximize then Minimize did not change the window state, and a click on the sidebar's 排行榜 row did not navigate. So the press has to be confirmed with a real mouse.
- [x] 5.2 In `packages/app/src/desktop/DesktopShell.tsx`, set `window.set({ frame: "none" })` on Linux before the first frame and render eight `desktop={{ windowResize }}` handles (four edges, four corners) at the window's outer edges; verify resizing works from each edge and corner, and that no handle is drawn off Linux or in full screen.

  Implemented. `frame: "none"` alone does **not** remove the native controls: `nsh-platform-linux`'s `chrome::apply_title_bar` adds a pair of `gtk::WindowControls` to the `GtkOverlay` whenever `titleBar.style === "hidden"` and **never reads `frame`**; only the non-hidden branch calls `remove_overlay`. The first version therefore left the GTK overlay buttons on top of the app's own — the reported overlap. The window now also reports `titleBar: { style: "default" }` at runtime, so NSH takes the `show_header` branch and removes the overlay, while `frame: "none"` still leaves the window undecorated. Both are set before the first frame. On the real Linux host all eight handles lay out exactly on their edges (geometry in 5.3) and are gone in full screen; the drag of a handle itself is pending a real mouse for the same reason as 5.1.
- [x] 5.3 Observe the app-drawn buttons on the real Linux host in light and dark, record their size and spacing against the previous GTK overlay, and confirm no GTK native controls remain and the app no longer loses the CSD frame's resize behaviour.

  Verified on Ubuntu GNOME (Wayland, `GDK_BACKEND=x11`) on the real entry `../App.tsx` with `nsh test apps/desktop/.nsh/WindowChromeHost.test.tsx --target linux` — two tests (light, dark), **2 passed, 0 failed**. In both themes `id:window-controls` lays out at `{x:1044,y:8,width:136,height:32}`, `hidden:false`, `clipped:false`, and the eight `window-resize-*` handles match their edges exactly (`top`/`bottom` 1180×8, `left`/`right` 8×780, the four corners 12×12).

  Pixel measurement of the shots (`artifacts/window-chrome/2026-12-09/chrome-{light,dark}.png`, both 1180×780) gives the **same** glyph geometry in light and dark: minimize a 10×2 bar at x1067–1076, maximize a 14×14 square at x1105–1118, close a 10×10 cross at x1147–1156, each centred on y≈23.5. That is three 32×32 targets with the button gap of 8 and the row padding of 12 inside the 136×32 row — button centres 1072 / 1112 / 1152, matching the glyph centres to within a pixel. Contrast against the bar is 6.6:1 / 18.1:1 / 19.0:1 in light (`#fafafa` bar) and 7.3:1 / 14.6:1 / 15.4:1 in dark (`#212121` bar), so the previous GTK overlay's **1.05:1** white-on-light controls cannot recur. The three app-drawn glyphs are the only ink in the top-right region, so no GTK native controls remain; the window also reports no `_GTK_FRAME_EXTENTS`, so there is no CSD frame and resize is app-owned through the eight marked handles rather than the removed frame.

  Not exercised: the actual press on Minimize / Maximize / Close and the drag of each handle — no tool on this host can inject pointer input into the app (see 5.1), so these stay pending a real mouse.
- [ ] 5.4 Keep macOS and Windows on the native path (frame kept, controls native), and keep them as implemented-pending-real-acceptance with the same unverified items as 4.4.

## 6. Visible edge and upstream migration

- [x] 6.1 On Linux and the Web host, draw a 1 point `border` token edge at the window's outer bounds in `DesktopShell`; it must take no pointer events, must not change content layout, must be absent in full screen and on macOS／Windows, and must leave the resize handles and page presses working. Verify with the Web shared shell test and on the real Linux host in light and dark.

  Verified 2026-12-11. The Web shared suite (`pnpm ui:test --target desktop --filter "a host without a system frame draws the app window edge"`) passed 1/1; `id:window-edge` sits at `{x:0,y:0,width:1180,height:780}`. The real Linux host suite (`nsh test apps/desktop/.nsh/WindowChromeHost.test.tsx --target linux`) passed 2/2; light and dark both report the same window-edge geometry, the eight resize handles keep their edge geometry, and the screenshots are `artifacts/window-chrome/2026-12-11/chrome-{light,dark}.png`. Pixel sampling reads the light edge as `#e5e5e5` at the outermost row/column, so the 1 point line is drawn. A separate Web-host screenshot (`nsh test apps/harness/.nsh/WindowEdgeWeb.test.tsx --target web`, 2/2) produced `artifacts/window-chrome/2026-12-11/web-{light,dark}.png` with fixture data; its live-data counterpart is the real Linux host suite above. A press on the resize handles or the page was not injected on this host (same pointer limitation as 5.1), so hit-testing the overlay remains covered by `pointerEvents: "none"` and the unchanged layout, not by a real mouse. Full screen uses the same `!fullScreen()` gate that 5.3 observed hiding the resize handles and control row; this run did not separately capture the edge there.

  Superseded on Linux by NSH 0.10.0: `titleBar.controls: "app"` keeps GTK's frame. The app now draws `window-edge` only on the frame-less Web host, and the eight resize handles are removed on every platform.

- [ ] 6.2 When NSH ships the API proposed in [longbridge/nsh#5412](https://github.com/longbridge/nsh/issues/5412) (currently `titleBar.controls: "system" | "app"`; use the released name), migrate Linux back to the official frame: set the hidden title bar to app-drawn controls, restore `frame: "default"` (remove the runtime `frame: "none"` / `titleBar.style: "default"` workaround), delete the app-drawn resize handles and the 1 point window edge, and keep the app-drawn buttons. Re-verify on a real Linux host that GTK's CSD shadow, rounded corners and resize borders are back and coexist with the app's buttons; macOS and Windows stay on their native path.

  Source migration is complete on NSH 0.10.0: Linux calls `window.set({ titleBar: { style: "hidden", height: 48, controls: "app" } })`, keeps the normal frame, and no longer mounts app resize handles or a Linux window edge. The shared Linux shell test asserts the app-owned resize targets are absent; Web `window-edge` remains.

  2026-12-17 follow-up: an ignored `nsh test ... --target linux` probe opened the production `../App.tsx` entry (network replaced only by the shell fixture) in the native GTK host on Ubuntu GNOME Wayland with `GDK_BACKEND=x11`. It passed 1/1: the window was visible, focused and normal; `bounds` and `contentBounds` were both 1180×780; `window-controls` was present at `{x:1044,y:8,width:136,height:32}`, not hidden or clipped; no `window-edge` or `window-resize-*` target existed. `artifacts/nsh-0.10.0-linux/chrome.png` shows only the app-drawn control row on the content surface. This verifies that the migrated production entry opens the real GTK window with the app controls and without the old app-owned resize layer. The screenshot is the content surface only, and no pointer was injected, so GTK CSD shadow/rounded corners, hit-testing the outside resize border and actual pointer resizing remain unverified; 6.2 stays open for those full-frame checks.

## Workflow follow-up

- Update the feature ledger row for the desktop shell once real-host evidence exists.
- Archive the change after review requirements are satisfied.
