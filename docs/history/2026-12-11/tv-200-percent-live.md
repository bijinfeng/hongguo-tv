# Android TV 200% 字号真实宿主验收（2026-12-11）

源码基线 `7b05b860ae3045c7b4fd398b87bb838aecc59231`，工作树包含本轮未提交改动。宿主为固定 Android TV AVD `hongguo-tv-api34-arm64`：API 34、arm64-v8a、1920×1080、density 320、`android.software.leanback_only`；安装 TV debug APK，使用当前真实目录与本地游客记录，不经过 adb reverse 或电脑 API。正式入口 APK SHA256：`fa3456336157f21f042d9d320c12cbbc3e04d71ddb7aa82f62d83f4c6b72d39e`。

## 流程与结果

- 模拟器以 `-no-snapshot -wipe-data -no-audio -no-boot-anim -gpu swiftshader_indirect` 冷启动成功，`sys.boot_completed=1`。其中 `-wipe-data` 已清空 AVD 原有应用数据和登录状态；本批仅覆盖新游客状态，不能沿用此前的已登录验收结论，不应再次使用该参数恢复测试。
- 系统字体设为 `2.0`、浅色，启动 `dev.hongguo.tv/.MainActivity`：截图可见首页品牌、四个文字导航项、搜索／设置图标、Hero 标题／集数／立即观看／查看详情和继续观看空状态；顶部导航与操作按钮未见重叠。视口下方仍有滚动内容，不据此断言整页无截断。
- 同一 200% 字体切到深色，截图可辨认选中导航、主按钮和空状态操作；未逐控件测量对比度与边界。
- 证据：`artifacts/ui-components/native-tv/tv-200-home.png`、`tv-200-dark-home.png`。
- 仍为 200% 浅色，从首页 Hero“立即观看”进入《狐灾》第 1 集：真实媒体正常出画，播放时钟由 `00:02 / 01:42` 推进到 `01:12 / 01:42`；`暂停` 后时钟在 `01:32` 保持 2 秒不变，`播放` 后继续推进到 `01:37`。
- 证据：`tv-200-playback-12s.png`、`tv-200-playback-clock.png`、`tv-200-playback-paused.png`、`tv-200-playback-paused-2s.png`、`tv-200-playback-resumed.png`。
- 随后截图仍显示第 1 集，但时钟从 `01:37` 回到 `01:10`／`01:11`，画面变为室内场景。没有记录主动 seek 操作，原因尚未确认；不能据此判定自动切集成功。证据：`tv-200-playback-next.png`、`tv-200-playback-next-clock.png`。
- 强制停止后重新以 200% 启动：首页 Hero 变为“继续第 1 集”，继续观看卡片显示“狐灾 · 第 1 集 · 01:11”；进入播放器后截图为 `01:15 / 01:42`，只证明非零本地检查点恢复，不证明此前 `01:37` 的最新进度保存。期间确认键曾打开“更多”，返回关闭面板后处于暂停态，不作为精确起播位置验收。
- 播放器“更多”进入的“播放设置”面板在 200% 下倍速、清晰度、音量与关闭按钮均完整可见。
- 证据：`tv-200-restart-home.png`、`tv-200-restart-resumed.png`、`tv-200-restart-resumed-clock.png`。

## 自动套件

- `pnpm test:tv-components` 使用原生图库 APK 与合成状态，不是正式业务入口。修复后单次最多输出 20 项 PASS，覆盖对话框初始焦点、被动内容拒绝焦点、确认安全取消、侧板／气泡返回焦点、等待态失焦与恢复及输入等；仍停留在首个浅色 100% profile，未进入 200% 组件 profile。
- 每次 profile 的外层总预算为 120 秒。日志顺序是先超时、终止 adb，随后清理期间出现 `UiAutomation service owner died` 和截图异常；不能将截图断连认定为超时根因。Swiftshader 宿主运行较慢，具体耗时原因未确认。已撤销截图降级改动，保留严格截图断言；六档全量 23／24 项仍未通过。
- 首次失败暴露的图库问题已修复，后续部分运行中的对应断言通过：对话框打开时聚焦动作按钮、等待态显式禁用按钮。修复在 `packages/ui/dev/Gallery.tsx`，不改变正式业务入口。部分输出见 `artifacts/ui-components/native-tv/emulator-2026-12-11/summary-partial.json`；超时日志保存在同目录。

## 上游阻塞

- `pnpm test:tv-native-business` 在真实搜索阶段失败：搜索页显示“搜索失败：内容服务暂时不可用，请稍后重试”，证据 `artifacts/playback/native-business-tv/native-watch-failure-light.*`。
- 同机宿主直接请求 `https://hongguoduanju.com/api/search/result?query=重生` 返回 HTTP `444`、`X-TT-System-Error: 3`；站点首页仍为 HTTP `200`。这支持上游搜索接口拒绝的判断，但不能排除全部客户端或模拟器侧问题。
- 本轮 200% 部分覆盖首页进入单集真实播放、暂停／恢复、非零本地检查点恢复和播放设置面板展示；关键词搜索需接口恢复后重跑。完整设置写入、自动切集、长播及时间回退原因仍未验证，不能把首页与单集证据外推为完整业务通过，也不能把这些缺口全部归因于搜索接口。

## 限制

- 只验证 1920×1080／density 320 的 API34 arm64 模拟器；物理电视遥控、硬解、4K、overscan 与观看距离仍按平台限制记录。
- 200% 首页人工核对覆盖浅／深两套外观，未逐项测量每个控件的触控或焦点边界。
- 中文 IME 候选、完整 TalkBack 播报与遍历仍未验收。
- 结束时系统字体设回 `1.0`、夜间模式设为 `no` 并停止 TV 应用；未证明夜间模式与测试前原值一致。

## 工程验证

- TV check／build／package、Gradle debug 与 instrumentation 构建及 `lintDebug` 通过；fmt、lint 与 tooling 269／269 通过。
- `pnpm ui:test --target tv` 退出码为 0，业务 21／21、浅深整页扫描各 1／1、Preview 1／1；共享套件包含跳过项。这些是 Web 宿主合成数据回归，不替代原生六档组件或真实业务验收。
- 本批未重跑完整 `pnpm verify` 或安全检查；未开始新的 macOS 30 分钟长播验收。
