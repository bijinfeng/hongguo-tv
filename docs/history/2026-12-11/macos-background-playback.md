# macOS 窗口失焦暂停与返回恢复（2026-12-11）

源码基线 `7b05b860ae3045c7b4fd398b87bb838aecc59231`，工作树包含本轮未提交改动。使用正式 macOS 入口、真实上游剧目与真实窗口焦点；不是合成 `setLifecycle`。

## 流程与结果

命令：

```sh
cd apps/desktop
nsh test .nsh/BackgroundPlaybackProbe.test.tsx --target macos --foreground
```

测试窗口获得焦点后开始真实播放，再通过系统把 Finder 切到前台 3 秒，随后切回测试窗口：

| 阶段        | 观察                                                    |
| ----------- | ------------------------------------------------------- |
| 播放中      | `focused:true`，进度 00:04，视频 1 个，显示“暂停”       |
| 切到 Finder | `focused:false`，进度停在 00:04，显示“播放”，无播放失败 |
| 切回窗口    | `focused:true`，仍停在 00:04，显示“播放”                |
| 手动恢复    | 点击“播放”后进度到 00:06，显示“暂停”，无播放失败        |

结论：窗口失焦会暂停并保留媒体画面；切回后保持暂停，用户点“播放”继续，符合当前播放器行为。`1 passed, 0 failed`，日志 `artifacts/macos-live-2026-12-11/background-playback.log`，截图 `background-resumed.png`。

## 限制

- 通过 Accessibility 最小化窗口时，NSH 测试宿主断开（`no host that takes test steps is connected`），因此“最小化／隐藏进入真正 background 后释放媒体、返回重新准备”不能用这个探针验证，仍需正式安装包或 CUA 会话。
- 本轮只验证真实剧目第 1 集从 00:04 到 00:06 的短时恢复；长播、强杀重启续播和所有片源解码兼容仍开放。
