# Design

## Context

动机与范围见 `proposal.md`。NSH 0.10.1 的 `lifecycle()` 有三个状态：`active` 表示窗口拥有焦点，`inactive` 表示窗口仍然可见但焦点在其他应用或窗口，`background` 才表示窗口不可见、最小化或被隐藏。当前代码同时存在两套约定：

- 浏览类读取（日历、排行榜、分类、季详情）使用 `lifecycle() !== 'background'`，与 `season-browsing` 中“可见 inactive 保留浏览读取”的既有规范一致。
- 另一批状态和页面却使用 `lifecycle() === 'active'`，把失焦当成离开。影响最大的是：
  - `store.ts` 把追更、预约、通知的页面活跃条件接上 `active`，而 `follow-state`、`reservation-state`、`notifications-state` 在失去活跃条件时会 `cancelRead()`、`invalidateWrite()`，并把 pending mutation 改成 `unknown`。
  - `pages/account/page-state.ts` 和设置账号页在失焦时调用 `flow.setActive(false)`；`account-state` 随即 `invalidate()` 正在进行的二维码或手机登录。
  - 历史库观察（`library-state`）、账号库轮询（`account-library-observer`）、演员资源键、详情和播放器动作、搜索建议都因 `inactive` 停掉或禁用。
  - `business-row.ts` 把“页面内操作/测量所有权”和“焦点恢复资格”塞进同一个 `active()`，失焦时递增 `foreground` 使排队完成和测量一起失效。
  - `Player.tsx` 的 foreground effect 在 `lifecycle() !== 'active'` 时暂停、保存并释放媒体；`playback.ts` 中为 macOS 全屏过渡写过的 `playbackForeground()` 已没有生产调用。

本变更要先确定一套可复用的生命周期语义，再逐项替换。`add-background-playback` 依赖其结果，不能把“失焦修复”和“真实后台继续播放”混成一个开关。

## Goals / Non-Goals

**Goals:**

- 统一使用 `active`/`inactive`/`background` 三态，明确“可见”“有焦点”“当前页面/账号所有权”三个独立概念。
- 接受过的写入和已开始的登录不因窗口可见性变化被取消或误报未知；可选读取只在真正的后台或离页时暂停。
- 失焦时页面动作仍可用、资源身份不丢、观察不乱；返回后不产生无关重取。
- 只有焦点恢复、键盘/遥控快捷键和自动下一季授权等权限保持前台限定。
- 播放器在 `inactive` 继续播放，在真实 `background` 仍按默认策略暂停、保存并释放资源，同时保留 macOS 全屏过渡的例外。

**Non-Goals:**

- 不实现后台继续播放、后台音频模式或任何新播放偏好；那属于 `add-background-playback`。
- 不改变真实后台对可选浏览读取的成本控制，也不改变账号/owner 切换的失效规则。
- 不新增 Rust 接口、HTTP/native 协议或持久化格式。
- 不把所有 `active` 机械替换成 `!== 'background'`；快捷键、焦点和自动下一季仍必须严格前台。

## Decisions

### 1. 用一个共享可见性模块取代页面内散落判断

在 `packages/app/src` 提供纯函数或小型语义模块，至少区分：

- `windowVisible(lifecycle)`：`lifecycle !== 'background'`。
- `windowFocused(lifecycle)`：`lifecycle === 'active'`。
- 页面/账号所有权：独立于窗口状态，由当前 route、detail 是否 present、account owner 或 visit 生成。

页面不要各自再写 `lifecycle() === 'active'` 表达“是否离开”。读、写、焦点、自动续季四类行为分别使用不同谓词：

| 工作 | 所有权来源 | `active` | `inactive` | `background` |
| --- | --- | --- | --- | --- |
| 已接受的 mutation、已开始的登录 | 页面/流程 + owner/visit | 完成 | 完成 | 完成至 settle，不因可见性作废 |
| 可选读取、轮询、搜索建议 | 页面/输入 + 可见性 | 继续 | 继续 | 可取消或暂停，返回后按所有权重取 |
| 焦点获取/恢复、快捷键 | 当前焦点意图 + 窗口焦点 | 可执行 | 不执行 | 不执行 |
| 自动下一季授权 | 当前播放会话 + 窗口焦点 | 可授权 | 不授权 | 不授权 |
| 播放器当前媒体 | 播放器页面 + 可见性策略 | 继续 | 继续 | 默认暂停/保存/释放 |

这样 `inactive` 仍被视为可见，只有 `background` 进入隐藏策略；同时不会把需要焦点的操作误放进后台。

### 2. 写入和登录从“可见性”中解绑

`follow-state`、`reservation-state`、`notifications-state` 现在把传给 `active` 的条件同时用于读刷新和写失效。改造后拆成两个概念：

- **读取活跃**：页面仍存在且窗口可见（`!== background`），供刷新和后台暂停使用。
- **写入所有权**：页面存在、owner 未变、visit 未过期。窗口失焦或进入真实后台都不调用 `invalidateWrite()`，也不把 pending intent 转成 `unknown`。只有离页、owner/section 切换、显式取消或流程替换才保持原有的失效和错误语义。

`library-state.setActive()` 保留“停止观察但不清除已接受写入”的边界，但把 `active` 的来源改成窗口可见性；账号观察器同样只在隐藏时停轮询。`account-state` 的 `flow.setActive(false)` 只在账号流程不再拥有登录尝试时调用（关闭、离页、方法替换），不在 `inactive` 或 `background` 调用；登录按原有到期时间自然过期。

这一拆分避免“已经发到服务端的请求因为用户点开另一个窗口而显示未确认”，同时保留进程退出后的不确定状态和重试能力。

### 3. 页面动作与资源身份不依赖窗口焦点

以下路径去掉生命周期中的焦点判断，只保留页面是否仍 active、owner 是否匹配：

- `pages/detail/state.ts` 的收藏、预约观察和播放入口；
- `pages/detail/feedback.tsx`、`DetailExtras.tsx`、`pages/player/PlayerActions.tsx`、桌面/TV 详情页中的动作可用性；
- `pages/calendar.tsx` 传出的 active；
- `pages/actor/state.ts` 的资源键，避免失焦变成 `undefined` 后返回重取；
- `account-library-observer.ts` 的轮询所有权；
- `navigation-policy.ts`、`desktop/navigation.ts`、`tv/navigation.ts` 的 `suggestionsActive`：失焦不关闭或取消已有建议，真实后台和离页仍可取消待处理读取。

这些位置的“可点击”“可读取”“已加载身份”属于页面和内容所有权，不属于键盘焦点。实际键盘/遥控事件仍由 host 在 `active` 下产生，不需要额外复制焦点守卫。

### 4. 个人页面把完成所有权和焦点所有权分开

`business-row.ts` 的 `createPersonalPageFocus` 目前只有一个 `active()`，既过滤测量/操作完成，也过滤排队聚焦。拆成：

- `live`：未销毁、当前页面 present、visit/scope/section 仍匹配；用于测量、mutation 完成回调与异步结果接收，窗口失焦不递增它。
- `focusable`：`live && windowFocused()`；仅用于真正请求系统焦点。

焦点恢复仍受原有 `intent`/`guard` 保护：失焦期间排队聚焦不执行，窗口回到 `active` 时若同一 visit/意图仍有效、用户没有更晚的焦点选择，才允许恢复。页面离开、账号切换或重新进入仍使旧 visit 失效，避免延迟结果把焦点带回错误列表项。

### 5. 播放器只在真正后台释放媒体

`Player.tsx` 不再用 `lifecycle() === 'active'` 作为播放条件：

- `inactive`：保持当前 `Video`/媒体表示和位置，不暂停、不保存为离开、不释放 lease、不重置统计。
- `background` 或页面离开：继续现有默认路径，取消 successor、暂停、checkpoint、flush 统计并释放媒体；返回时准备一个暂停的播放 owner，不自动恢复。
- 播放器内的自动下一集在可见会话中仍按用户设置工作；自动下一季仍要求窗口 `active`，维持 `season-browsing` 规范。

macOS 全屏切换期间 host 可能短暂报告 `background`/`inactive`。不能重新把 `inactive` 当成“真实失焦即暂停”。桌面入口需要把当前窗口的 `focused`/`mode`/`minimized` 状态以 reactive 方式提供给播放器（沿用或扩展 `shared/player-window.ts` 端口），并用“真实不可见且不是仍聚焦的全屏过渡”来判断后台。旧的 `playbackForeground()` 需按新语义改写或替换；现有单测里“inactive 且 focused 为真才算前台”的断言要更新，不能再把普通失焦当离开。

### 6. 统计和既有服务规则跟随真实播放

`watch-statistics` 原来的“前台播放”改为可见窗口内实际前进的媒体时间：`inactive` 期间媒体继续前进就正常累计；真实后台在默认暂停策略下没有前进，因此不产生统计。`running()`/`playingIdentity` 的可见性条件同步改为窗口可见，而不是仅 `active`，否则画面/进度在播放而统计或诊断身份被错误清零。真实后台的可选读取和统计批次仍沿用原有 owner/epoch 和迟到响应保护。

## Risks / Trade-offs

- **共享前提写漏一个模块** → 先用 `rg` 审计全部 `lifecycle() === 'active'`，再按“写入/读取/动作/焦点/续季”分组替换，并为每个分组补 `inactive` 用例；任何保留 `active` 的位置必须在代码旁说明为什么需要焦点。
- **后台登录/写入继续使用网络** → 这是用户已经触发的操作，不应因切换窗口丢失；可选轮询仍可在真实后台停止，账号切换和进程退出仍保持原有失效边界。
- **延迟焦点恢复抢焦点** → 不在完成时直接聚焦；继续使用 intent/section/visit 守卫，失焦期间只记录不执行，返回时重新验证最新意图。
- **macOS 全屏过渡被误判为后台** → 使用桌面窗口状态而非单一 lifecycle 推断，保留全屏过渡确认；真机观察全屏进入/退出、最小化和切换应用三条路径。
- **放宽页面动作导致离页后仍可操作** → 页面所有权仍严格由 route/present/owner 决定；本变更只移除窗口焦点，不移除离页失效。

## Migration Plan

没有持久化或协议迁移。按风险从低到高落地：

1. 增加共享可见性谓词和单测，审计所有生命周期判断。
2. 拆分写入/登录/观察所有权，确保 accepted work 不因可见性作废。
3. 拆分个人页面完成与焦点，更新详情/演员/动作/建议路径。
4. 改播放器可见性、全屏过渡和统计条件。
5. 更新受影响的既有 OpenSpec 主规范、回归测试和 `docs/feature-ledger.md` 的真实宿主边界记录。

回滚只需撤回 `packages/app` 和测试改动，不涉及数据库或外部契约。完成后再进入 `add-background-playback`。
