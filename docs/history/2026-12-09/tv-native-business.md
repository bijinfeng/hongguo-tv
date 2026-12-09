# TV 当前源码真实观看与重启续播（2026-12-09）

源码 `be61550d20cd7566ab9b5bdd1554c6da86eff5ef`，macOS arm64。固定 AVD `hongguo-tv-api34-arm64`，API34、arm64-v8a、1920×1080、density 320、1536 MiB／2 核。使用当前源码的 Android TV 宿主 APK、真实上游目录与真实媒体；AVD 安装后保留原应用数据。

## 构建与 APK

`pnpm test:tv-native-business` 首次运行在 `pnpm package --target tv` 阶段被脚本固定的 10 分钟超时终止：Rust 的 `libnsh.so` 编了 6m28s，APK 已产出，随后 Gradle 联网解析依赖停在 TCP `SYN_SENT`。这是环境/依赖解析阻塞，不是功能失败。

改用离线 Gradle：

```sh
cd apps/tv/android
./gradlew --offline --no-daemon assembleDebug assembleDebugAndroidTest
```

退出码 0。当前宿主 APK `apps/tv/android/app/build/outputs/apk/debug/app-debug.apk`，SHA-256 `b33fa99630bcf61783aa67812246316da1315452301e295f97743a16128c4d28`；测试 APK SHA-256 `fdbc3f483df990c43714be8ac8425adf26bd5dc05ed4d10dd6c7c863f8e77c67`。安装后 Leanback 入口解析为 `dev.hongguo.tv/.MainActivity`。

## 真实观看

命令：

```sh
adb -s emulator-5554 shell am instrument -w \
  -e suite native-business -e phase watch -e appearance light \
  dev.hongguo.tv.test/dev.hongguo.tv.T0Acceptance
```

结果 **浅色、深色、130% 字号各 18/18 通过**：真实首页、真实搜索、中文输入提交、真实目录结果、真实详情、首集真实播放时钟推进、暂停保持、seek 后解码恢复、前后台、下一集真实解码、分层 Back 与来源焦点、真实观看记录提交。深色档有一次可见的重试按钮恢复，失败路径保留在日志里。日志 `artifacts/macos-live-2026-12-09/tv-native-watch-{light2,dark,large-text}.log`。

## TalkBack

保存 AVD 原设置（`accessibility_enabled=0`、无启用服务）后启用 TalkBack，执行：

```sh
adb -s emulator-5554 shell am instrument -w -e suite talkback \
  dev.hongguo.tv.test/dev.hongguo.tv.T0Acceptance
```

**12/12 通过**：朗读反馈服务保持启用、首页设置动作有名称、TalkBack 焦点到达 `nav-settings`、无障碍打开设置页、两个原生开关的 checked 语义、焦点转移与释放、Back 返回首页、导航后服务仍启用。跑完已恢复 `accessibility_enabled=0` 并删除启用服务。日志 `artifacts/macos-live-2026-12-09/tv-talkback.log`。这不证明实际语音播报或完整 TalkBack 遍历。

## 重启续播

自动 `phase resume` 在第一条断言失败：`restart retains native continuation`。原因是验收 APK 仍按旧版“我的”页面查找完整标题和“选集与详情”文字；当前页面把续看卡标题单行省略，详情入口是卡片右侧的 chevron。失败保留在 `tv-native-resume-light*.log`；尝试更新测试导航的改动未稳定到达续看列，已还原，不把测试改动当成产品修复。

当前宿主的真实用户路径已手工观察：

1. 冷启动后“精选”页的“继续观看”显示《重生归来，我收回侯府一切荣华》第 2 集，剩余 02:25。
2. “我的”页同样显示该续看卡，第 2 集，剩余 00:44。
3. 进入详情显示完整标题与“继续第 2 集”。
4. 确认后播放器恢复到 `00:23 / 02:48`，第 2 集真实出画。

截图：`tv-home-after-restart.png`、`tv-mine-after-restart.png`、`tv-resume-detail.png`、`tv-resume-player.png`、`tv-resume-resume-home-light5.png`。

## 限制

- 当前源码的 watch 已跑浅色、深色、130% 字号三档；resume 只手工验证了浅色，深色／大字 resume 未单独跑；长播、中文 IME 候选、实际语音播报与完整 TalkBack 遍历未在本轮取得当前源码证据。TalkBack 共存与语义套件 12/12 通过。
- 自动 resume 套件的文本/方向导航未跟上当前“我的”页面布局，需后续改为按 `home-continue-*` 稳定 ID 或空间方向定位；不能用手工观察替代自动化通过，也不能反过来把测试失败说成产品失败。
- `pnpm test:tv-native-business` 的固定 10 分钟打包超时在冷 Rust 构建加 Gradle 联网解析时不够用；离线缓存可用，但脚本本身未传 `--offline`，需在 CI/网络环境补齐或调整依赖缓存。
- TV 打包／验收过程会把 `packages/ui/theme.tv.json` 写成另一套值（如 `control-height-md` 32→36、`font-size-lg` 14→`"18px"`），与 HEAD 的设计生成基线不一致；本轮已还原且未提交，后续需定位是 NSH 打包的哪一步写入，避免构建在干净工作区留下漂移。物理电视、硬解、4K 与真实遥控仍按平台限制记录。
