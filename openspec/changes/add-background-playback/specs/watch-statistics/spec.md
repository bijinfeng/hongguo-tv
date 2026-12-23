# Spec Delta

## MODIFIED Requirements

### Requirement: Actual playback time is the only source

系统 SHALL 只累计媒体实际处于播放状态且时间持续前进的区段：可见窗口（`active` 或 `inactive`）内的真实播放，以及桌面端用户显式启用后台播放后 `background` 中的持续播放，均按同一规则计入；窗口状态本身不得产生时长。相邻样本的 monotonic elapsed MUST 为正且不超过 5 秒，媒体 position advance MUST 为正且不超过 `elapsed * playback_rate + 1` 秒；计入时长 MUST 为 `min(elapsed, advance / playback_rate * 1000)`，倍速不得放大墙钟时长。

#### Scenario: Paused or buffered playback

- **WHEN** 播放暂停、缓冲、后台未继续、结束或时间样本没有前进
- **THEN** 该区段不产生统计时长，恢复后只累计新的真实前进区段

#### Scenario: Visible inactive window advances playback

- **WHEN** 窗口处于 `inactive` 但可见，且媒体时间持续真实前进
- **THEN** 该区段按实际前进时长计入统计，不因窗口失去焦点而中断或清零

#### Scenario: Intentional background playback advances

- **WHEN** 桌面端 `backgroundPlayback` 已开启，窗口处于 `background` 且媒体时间持续真实前进
- **THEN** 该区段按同一真实前进公式计入统计

#### Scenario: Seeking does not inflate time

- **WHEN** 用户拖动进度或恢复到已有位置而没有经过播放
- **THEN** 跳转距离和恢复位置不计入观看累计

#### Scenario: Long gap, rate change or clock suspension

- **WHEN** 两个播放样本间隔超过 5 秒、播放速率改变、媒体时钟倒退或宿主挂起后恢复
- **THEN** 当前区段被切断，只有新的 advancing 样本重新建立锚点；任何跳跃距离都不计入

#### Scenario: Crosses local midnight

- **WHEN** 一个连续 advancing 区段跨过宿主本地午夜
- **THEN** collector 按本地 `YYYY-MM-DD` 切成两项，单项只属于其真实日期；服务端以请求的 `as_of_day` 剪枝，并拒绝距当前 UTC 日超过 1 天的日期
