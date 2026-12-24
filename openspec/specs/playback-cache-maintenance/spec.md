# playback-cache-maintenance Specification

## Purpose

定义播放媒体缓存占用的真实可观测性、手动清理的安全边界，以及桌面与 TV 本机数据设置中的状态展示、操作反馈和失败恢复。

## Requirements

### Requirement: Cache usage reflects live prepared media

The system SHALL report accounted playback-media bytes and the count of immediately reclaimable idle entries from the live media cache. The snapshot MUST reflect actual prepared resources rather than scanning unrelated directories or inventing a persistent cache capacity.

#### Scenario: Nothing is prepared

- **WHEN** no playback-media resource is prepared or retained and no entry is idle
- **THEN** the reported usage is zero bytes with zero reclaimable entries

#### Scenario: Playback media is live

- **WHEN** incremental media, a temporary prepared file, or fetched segmented media is held by the playback cache
- **THEN** the reported byte count reflects the live accounted resources, and newly published or actively read resources are not reported as immediately reclaimable

#### Scenario: A resource finishes

- **WHEN** a retained resource is released and its final reader ends
- **THEN** subsequent usage no longer counts that resource's bytes

### Requirement: Manual cleanup never invalidates playback in use

The cleanup operation SHALL immediately reclaim only entries that satisfy the cache's existing idle policy: they have no active readers and have remained idle for the configured idle interval. It MUST NOT remove a recently published handle merely because no read is in flight, MUST NOT cancel preparation, and MUST be idempotent.

#### Scenario: A player pauses between range reads

- **WHEN** a playback handle is still owned by a player between two reads and the user clears the cache
- **THEN** the handle remains valid and its next media request succeeds

#### Scenario: An idle entry is reclaimable

- **WHEN** an unreferenced entry has passed the idle interval and the user clears the cache
- **THEN** the entry and its owned temporary resources are removed and a repeated clear reports no further removal

#### Scenario: Preparation is in progress

- **WHEN** media is still being prepared while the cache is cleared
- **THEN** preparation is not canceled and a handle it later publishes is not invalidated by that clear

### Requirement: Cleanup is isolated to playback media

The cleanup operation SHALL affect only resources owned by the playback cache. It MUST NOT modify watch history, account data, preferences, reservations, notifications, viewing statistics, or other persistent application data, and responses MUST NOT disclose upstream URLs, content keys, or filesystem paths.

#### Scenario: Cache is cleared while persistent data exists

- **WHEN** the user has history, account state, preferences, and other saved records and clears playback cache
- **THEN** all of those records remain unchanged while only eligible playback resources are released

### Requirement: Host transports expose equivalent maintenance

The HTTP service and embedded native bridge SHALL expose the same usage read and cleanup result semantics behind their existing origin and routing boundaries. Both MUST reject unsupported methods or parameters explicitly, mark maintenance responses non-cacheable, and report an unavailable host capability rather than a fabricated zero when playback is not configured.

#### Scenario: Desktop and native hosts read usage

- **WHEN** each configured host serves a cache-usage request for the same underlying cache state
- **THEN** both return the same accounted bytes and reclaimable-entry count in their common response envelope

#### Scenario: Playback service is absent

- **WHEN** a host without a configured playback service receives a cache maintenance request
- **THEN** it returns an explicit unavailable failure and the UI does not present it as an empty cache

#### Scenario: A request is malformed

- **WHEN** a cache maintenance request uses an unsupported method or an unexpected query or body field
- **THEN** the host rejects it with an explicit client error and performs no cleanup

### Requirement: Local-data settings show real cache state

The shared desktop and TV local-data panel SHALL display the current playback-cache usage with loading and error states, offer cleanup only when reclaimable entries exist, prevent duplicate submission while pending, and refresh from the real result. It MUST NOT display a persistent capacity limit, capacity slider, or offline-download control.

#### Scenario: Opening local-data settings

- **WHEN** the user opens the local-data panel
- **THEN** the panel loads and displays the host's current usage without showing an invented maximum capacity

#### Scenario: Cleanup succeeds

- **WHEN** reclaimable entries exist and the user activates cleanup
- **THEN** duplicate submission is blocked while pending, the displayed usage updates from the response, and success does not interrupt any live playback

#### Scenario: Read or cleanup fails

- **WHEN** loading usage or clearing cache fails
- **THEN** the panel keeps a recognizable error state with a retry path and does not show a fabricated zero or success result

#### Scenario: Desktop, TV, and enlarged text layouts

- **WHEN** the local-data panel is shown on desktop, TV, or TV with enlarged text
- **THEN** cache usage, its action, divider, and restore-defaults row remain readable, focusable, and non-overlapping
