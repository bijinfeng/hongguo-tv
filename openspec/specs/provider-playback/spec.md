# provider-playback Specification

## Purpose
Resolve a selected episode to a playable representation inside one Provider's routes while preserving identity, bounded recovery, media safety and cancellation.

## Requirements

### Requirement: Provider-scoped playback selection

Playback SHALL accept a provider-qualified series, episode and content family and resolve only through that Provider. The resolved representation MUST match the requested episode identity. The system MUST NOT select another Provider by title, visible episode number or approximate duration.

#### Scenario: Another platform has the same title
- **WHEN** the selected Provider cannot play an episode but another Provider has a similarly titled drama
- **THEN** the other Provider is not consulted and the selected identity remains unchanged

#### Scenario: Resolver returns another episode
- **WHEN** a route model identifies a different video ID from the selected episode
- **THEN** the candidate is rejected and cannot become the current media

### Requirement: Same-Provider route fallback

The system SHALL attempt only routes declared by the selected Provider, in bounded priority order and within a total deadline. Recovery MAY continue on recoverable transport, empty-source or media-preparation failures. Access denial, region restriction, DRM or paywall rejection, invalid input, identity mismatch and configuration failure MUST stop recovery.

#### Scenario: Web route times out
- **WHEN** the hongguo web route times out and a same-provider App route is available
- **THEN** the App route may be attempted within the same provider budget

#### Scenario: Access is denied
- **WHEN** a route reports an access, region or DRM restriction
- **THEN** playback stops with that classified failure and does not try a bypass or another platform

### Requirement: Normalized media candidates and readiness

Routes and plugins SHALL return normalized media candidates with a media kind and host-validated source metadata. The contract SHALL represent MP4 and HLS candidates; a host that cannot deliver a kind SHALL report it as unsupported rather than succeed. A candidate SHALL be reported playable only after the host validates and prepares a stable representation.

#### Scenario: HLS candidate is prepared
- **WHEN** a plugin returns a finite VOD HLS candidate whose playlists, segments and keys stay inside the Provider network policy
- **THEN** the host publishes opaque playlist and child-resource handles without exposing upstream addresses

#### Scenario: HLS uses an unsupported feature
- **WHEN** an HLS candidate is live, uses DRM/SAMPLE-AES, references an unknown URI-bearing tag or exceeds host resource limits
- **THEN** playback returns an explicit classified failure without fabricating success

#### Scenario: MP4 metadata is inconsistent
- **WHEN** a candidate declares a length or range representation that fails host validation
- **THEN** the candidate is rejected and may be followed only by a permitted same-provider route

当前实现边界：通用播放宿主已经以独立 crate 承接会话与媒体准备，内置红果通过 `PlaybackBackend` 接入。宿主投递 MP4 与有限 VOD HLS；HLS 主/子播放列表、分片、初始化段和 AES-128 密钥经懒加载代理进入同一不透明句柄树。根和子播放列表句柄带 `.m3u8` 后缀，媒体段只带安全白名单中的通用容器后缀，以帮助平台播放器识别类型；响应类型也只保留白名单中的 HLS 媒体类型。直播、SAMPLE-AES/DRM、未知 URI 标签和超限资源仍明确失败；平台解码器能否播放 HLS 由真实目标验收，宿主不做转码。

### Requirement: Host-owned network boundary

The host, not the plugin, SHALL enforce the media network boundary: HTTPS by default, declared domain allowlists, no URL credentials or fragments, public-address and DNS-rebinding protection, redirect validation, finite deadlines, response limits and an explicit header allowlist. Caller- or plugin-supplied local file paths and arbitrary upstream proxies MUST be rejected.

#### Scenario: Plugin returns a private address
- **WHEN** a plugin candidate targets loopback, a private address or a hostname that resolves there
- **THEN** the host blocks the request before connecting

#### Scenario: Redirect leaves the allowlist
- **WHEN** an allowed media endpoint redirects to an unlisted origin
- **THEN** the redirect is refused and the candidate fails without leaking request secrets

### Requirement: Cancellation and ownership

Changing episode, Provider, route or player lifecycle SHALL cancel obsolete resolution and media preparation. Shared work SHALL remain active only while it has a live owner. A late result MUST NOT publish into a newer playback session or write history.

#### Scenario: Switch provider while resolving
- **WHEN** the viewer changes Provider before the previous route completes
- **THEN** the previous job is cancelled or detached and only the new selection can become active

#### Scenario: Last owner leaves
- **WHEN** every owner of a pending resolution leaves the player
- **THEN** its network work and temporary media resources are released within a bounded interval

### Requirement: Classified sanitized playback failures

Playback failures SHALL expose stable categories that distinguish retry, same-provider route change and unavailable content, without upstream URLs, tokens, cookies, device identifiers, response bodies or local paths. A failed resolution MUST NOT change viewing history or claim a playable source.

#### Scenario: Error contains a signed URL
- **WHEN** an upstream failure includes a signed media URL
- **THEN** the client and ordinary diagnostics receive only a sanitized category and recovery action

#### Scenario: Failure after progress exists
- **WHEN** playback resolution fails while an earlier checkpoint exists
- **THEN** the earlier checkpoint remains intact and no new progress is saved
