# macOS 正式桌面入口真实浏览与游客播放（2026-12-09）

源码 `be61550d20cd7566ab9b5bdd1554c6da86eff5ef`，干净工作树，macOS arm64。使用 `apps/desktop/App.tsx` 正式入口、包内 Rust 与真实上游；窗口 1180×780，平台 `macos`。账号页显示“还未登录”，本轮只产生游客本机记录，没有登录、云写、收藏或游客合并。

## 只读浏览

命令：

```sh
nsh test .nsh/NativeLiveBrowsing20261209.test.tsx --target macos
```

结果通过。依次完成首页、真实搜索“重生”、搜索结果、详情、返回搜索并回车重开同一部剧、排行榜、上新日历、设置、账号页和观看记录页。账号页显示“还未登录 / 登录账号”，本机片库为空。日志 `artifacts/macos-live-2026-12-09/read-only-browsing-rerun.log`，截图同目录 `native-browsing-*.png`。

首轮在同一设置页按旧入口找 `id:settings-account` 失败；当前设置已改为分类 Tabs，先按 `settings-tab-account` 后进入账号页即通过。这是验收脚本未跟上页面改版，不是产品失败。

## 游客真实播放

命令：

```sh
nsh test .nsh/NativeLivePlayback20261209.test.tsx --target macos --foreground
```

通过的轮次（`guest-playback-final.log`、`guest-playback-extended.log`）实测：

| 阶段     | 观察                                                             |
| -------- | ---------------------------------------------------------------- |
| 真实媒体 | 《重生1978：这个女知青我不娶了》第 1 集，共 198 集，真实画面出画 |
| 进度     | 3 秒 → 6 秒                                                      |
| 暂停     | 6 秒 → 6 秒，1.5 秒内稳定                                        |
| 恢复     | 恢复到 8 秒                                                      |
| seek     | 右方向键从 8 秒到 18 秒                                          |
| 切集     | 下一集重新起播，进度从 3 秒推进                                  |
| 历史     | 同会话观看记录显示“第 1 集 · 看到 00:08”                         |

截图：`native-playback-playing.png`、`native-playback-paused.png`、`native-playback-resumed.png`、`native-playback-seeked.png`、`native-playback-next-episode.png`、`native-playback-history.png`。

## 未通过／未完成

- **全屏停播**：进入系统全屏后画面仍在，但进度停在 00:18，30 秒内没有推进；截图 `native-playback-failure-fullscreen.png`，日志 `guest-playback-extended.log`。这与 2026-12-05 记录的“全屏进度停住”一致，是当前 MVP 的真实缺陷，不是测试脚本断言问题。
- **重启续播**：`nsh test` 的 App 每次 `open` 使用隔离应用数据，不能用第二次 `open` 证明真实桌面重启后的历史；同会话记录已验，重启持久仍要在正式安装包或稳定数据目录的桌面会话补验。
- **清晰度切换、后台暂停、长播、真实失败恢复**：本轮未取得证据。
- **窗口焦点抖动**：全屏失败后连续几轮 `nsh test --foreground` 的窗口报告 `focused:false`，详情页显示“开始观看”但播放不启动；已保留 `guest-playback-fullscreen.log`、`guest-playback-fullscreen-rerun.log`、`guest-playback-display1.log`。这些轮次的失败是宿主焦点问题，不能据此判定播放回归，也不能当作通过。
- 生成的测试文件位于 `apps/desktop/.nsh/`，属于忽略的验收脚手架，不是交付源码。

## 边界

- 只覆盖 macOS 桌面宿主和游客本机数据；账号登录、云端播放进度、收藏／取消、追更、预约、提醒已读、游客合并没有验证。
- 只读页面与游客播放的通过不能替代完整 MVP；全屏停播和重启续播仍是开放缺口。
