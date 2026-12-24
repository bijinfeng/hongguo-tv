# Tasks

## 1. 协议与核心

- [x] 1.1 核对固定源码并落实两种预约身份、两组完整分页与 gzip 数字写入；用协议回归验证 query、session、预算和身份边界。
- [x] 1.2 接通 AccountService 的 scope、闸门、取消排空、ACK／读回及刷新凭据 CAS；用账号回归验证切号、丢响应、缺身份与关闭，并更新模块文档。

## 2. 契约与适配

- [x] 2.1 接通 HTTP／native 同用例和错误，生成 OpenAPI／TS；以适配回归、codegen --check 验证 DTO 与错误边界。
- [x] 2.2 实现 client 精确目标／快照／确认校验与 membership；Node 回归覆盖大数字字符串、缺身份、scope、取消和未确认响应。
- [x] 2.3 在安全的已登录夹具下验证 HTTP／native 正向确认与未确认结果一致；明确记录无法覆盖的真实或夹具边界，不以游客拒绝代替正向。

## 3. 共享 UI 与状态

- [x] 3.1 接通预约 controller 与 store，保护 scope、后台、旧读取、未知结果和显式重试；状态回归验证不自动重发、两种目标与已上线迁移。
- [x] 3.2 接通账号预约页、日历和待上线季入口；三端 NSH 回归覆盖游客登录返回、取消邻项、来源恢复与新意图保护，并交付动效／设计文档。

## 4. 审查与交付

- [x] 4.1 完成功能／UI 源码交叉审查并修复确定问题，统一 check、build、codegen --check、严格规格验证和冻结后完整 verify；保留真实验收缺口。
- [ ] 4.2 正式入口使用本机保留账号与真实数据观察预约列表、日历及季入口、返回和失败恢复，保留去敏证据。
  - 2026-12-21 进展：真实保留账号预约列表为空；日历 `20261225` 返回 24 条真实待上线条目并成功打开真实条目 `authorized-reservation-target`（丑小鸭与万人迷第六季），完成预约添加／取消与列表读回（证据 `artifacts/real-account/`，已去敏）。仍缺季入口、失败恢复及 Desktop native／Android TV 宿主观察；4.2 保持未勾选。
- [x] 4.3 取得适用云写授权后，用明确真实目标验证预约、正常重开、取消与完整读回；不自动退出或复制凭据。
  - 2026-12-21：用户授权账号验证后，以真实目标条目 `authorized-reservation-target`（丑小鸭与万人迷第六季）经 Web harness 正式入口验证：`calendar-reservation` 预约→`已预约`，sync idle；重启 core-api 后预约列表仍含该条目（upcoming_total=1）；`reservations-cancel-item-authorized-reservation-target` 取消后行消失，读回 reservations=0；最终重启复核原空状态已恢复。证据 `artifacts/real-account/manifest.json`、`calendar-reservation-{before,added}.png`、`reservations-{after-restart,cancelled-empty}.png`（身份已去敏），未复制凭据、未自动退出。
- [ ] 4.4 在真实宿主检查浅／深色、尺寸／字号、焦点／按键与动效，分别记录 harness、桌面和 TV 的适用结果与限制。
  - 2026-12-21 进展：Web harness 正式入口（隔离 ui capture 项目，显式合成已登录账号／预约快照）完成桌面 1180／1440 × light/dark 与 TV 960×540 light/dark／200% 字号矩阵，覆盖预约待上线／已上线长列表（各 24 条）、返回与焦点测试（`artifacts/account-library-ui/web/{desktop,tv}/reservations-*.png`，manifest 记录来源与边界）；修复 TV 预约封面占位在 200% 字号下竖排换行（`compactPlaceholder`）。焦点／按键／pending／失败／unknown 状态由 `reservations.tsx`／`calendar.tsx` headless 回归覆盖。仍未观察 Desktop native（macOS 锁屏）与 Android TV 已登录宿主（AVD 无登录会话，云写未授权），4.4 保持未勾选。
- [x] 4.5 更新功能台账／历史证据并只提交本批拥有文件；核验 hooks 和工作区，不推送。
