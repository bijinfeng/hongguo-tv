# macOS 全屏播放停住（2026-12-11）

源码基线 `7b05b860ae3045c7b4fd398b87bb838aecc59231`，工作树包含本轮未提交修复。macOS arm64，使用正式桌面入口、真实 NSH 窗口模式与真实视频解码；本地媒体来自现有 `apps/tv/fixtures/t0-a.mp4`，通过 `tooling/src/player-fixture.mjs` 提供。该轮是窗口与播放状态修复验收，不是真实上游内容验收。

## 根因

全屏按钮触发窗口模式切换后，NSH 在过渡期间短暂报告 `lifecycle() === "background"`，但窗口状态同时为：

```text
mode=fullScreen, visible=true, focused=true
```

播放器原有前台判断只接受 `lifecycle() === "active"`，因此把这段过渡当成真实进入后台：暂停、写入检查点并停止媒体。系统动画结束后 lifecycle 回到 `active`，但用户仍停在暂停状态，画面与时间不再推进。此前 `00:18` 停住与 2026-12-05 的现象由此得到解释。

## 修复

- `packages/app/src/playback.ts` 新增 `playbackForeground`：页面在前台时，`active` 直接放行；`inactive/background` 仅在窗口仍有焦点时放行；窗口模式切换的 1 秒保护窗内也保持前台。
- `packages/app/src/pages/Player.tsx` 在进入或退出全屏时开启短暂模式过渡，并在组件卸载时清理计时器。
- 真正失去窗口焦点或进入后台仍会暂停；1 秒后若 lifecycle 仍非 active，现有暂停与释放路径继续执行。

## 真机证据

命令：

```sh
node --input-type=module -e "import { playerFixture } from './tooling/src/player-fixture.mjs'; const fixture = await playerFixture({ port: 18997 }); console.log(fixture.origin); await new Promise(() => {});"
nsh test .nsh/FullscreenPlaybackProbe.test.tsx --target macos --foreground
```

修复前同一探针在进入全屏后立即显示暂停，进度 3 秒持续不变。修复后：

| 阶段         | 观察                                      |
| ------------ | ----------------------------------------- |
| 进入前       | `normal`，进度 3 秒，视频 1 个            |
| 全屏 0–500ms | `fullScreen`、`focused:true`，进度 3→5 秒 |
| 全屏 1–2 秒  | 进度 5→6 秒                               |
| 退出全屏     | 回到 `normal`，视频仍在，进度继续到 10 秒 |

通过结果：`1 passed, 0 failed`。日志 `artifacts/macos-fullscreen-probe-2026-12-11/probe-final2.log`，截图 `before.png`、`fullscreen.png`。

## 回归

- `pnpm ui:test --target desktop --filter 'fullscreen lifecycle'`：1 passed。
- `nsh test apps/desktop/App.test.tsx --filter 'public window fullscreen'`：1 passed。
- `nsh test apps/desktop/App.test.tsx --filter 'background releases playback'`：1 passed，真实后台仍释放媒体。
- `pnpm check --target desktop`、`pnpm lint`、`pnpm exec oxfmt --check` 通过；Cargo 只保留未使用 patch 的既有警告。

## 真实剧目复验

屏幕解锁后，正式 macOS 入口的 `LiveFullscreenQualityProbe.test.tsx` 通过（1 passed）：

- 首页精选真实剧目进入详情并自动起播，进度达到 00:06 后继续增长。
- 全屏阶段 `normal → fullScreen`，窗口始终 `visible:true`、`focused:true`，进度 `00:06 → 00:12`，视频节点保持 1 个。
- 退出全屏回到 `normal` 后继续到约 `00:16`，没有播放错误。
- 清晰度真实选项为 `360P / 480P / 540P / 720P / 1080P`；选择 `720P` 后进度继续到约 `00:19`，无错误。

命令与日志：

```sh
cd apps/desktop
nsh test .nsh/LiveFullscreenQualityProbe.test.tsx --target macos --foreground
```

日志：`artifacts/macos-live-2026-12-11/live-fullscreen-quality.log`；截图：`playing.png`、`fullscreen.png`、`quality-720p.png`。

## 限制

- 本轮已取得线上剧目全屏与 720P 切换证据；仍不等于真实账号、长播、强杀重启续播或所有片源解码兼容通过。
- 全屏按钮与退出路径已观察；真实 macOS 上的 Escape 退出、切到其他应用后返回、后台恢复和长播仍须继续验收。
