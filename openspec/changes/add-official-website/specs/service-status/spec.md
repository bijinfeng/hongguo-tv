## Purpose

Verify the real upstream API and media-source path from a fixed VPS, using the actual Rust client code, and publish measured results without claiming that a media segment proves decoding or that one VPS represents every user's network.

## ADDED Requirements

### Requirement: The check reuses the real client code

The service check SHALL use the same `CatalogClient` and playback provider/model code as the client to discover a real series and episode, request a real playback model, and read a bounded media segment. It MUST NOT maintain a second hand-written upstream request path.

#### Scenario: Real catalog and playback flow

- **WHEN** a scheduled check runs
- **THEN** it uses the core's public content and playback APIs, reports the observed step outcomes, and does not fabricate content, URLs or success.

#### Scenario: Upstream shape changes

- **WHEN** an upstream endpoint or response shape changes
- **THEN** the check follows the same core change as the client; a separate probe implementation is not required.

### Requirement: Media verification is bounded and honest

The media step SHALL request a small byte range from the selected media source and verify an acceptable HTTP status, content type and non-empty bytes. It MUST NOT download the full media, persist media bytes or claim that decoding/playback succeeded. The report MAY include codec, quality and byte count, and MUST label the result as “媒体段可获取”, not “视频可播放”.

#### Scenario: Media range succeeds

- **WHEN** the selected source returns a valid range
- **THEN** the step reports the status, byte count and latency, and the page states that decoding/playback is not verified.

#### Scenario: Media range fails

- **WHEN** the range request fails, times out or returns no bytes
- **THEN** the media step fails while other step results remain visible.

### Requirement: Checks run on a fixed, labelled vantage

The service SHALL run on the configured VPS and label the vantage with the configured region/name. It MUST NOT claim the result represents mainland China, another region or every user's network. A VPS region change MUST be a configuration change, not an inferred value.

#### Scenario: VPS region shown

- **WHEN** the status page renders
- **THEN** it shows the configured VPS region/name and the last check time.

#### Scenario: No nationwide claim

- **WHEN** a check succeeds from the VPS
- **THEN** the page does not state that all users or a whole country can reach the service.

### Requirement: Component health is conservative

A step/component SHALL be `operational`, `degraded`, `outage`, `no_data` or `maintenance`. The service MUST confirm failures across consecutive checks before declaring an outage, require consecutive successes before recovery, and treat latency above the configured threshold or a partial step failure as `degraded`.

#### Scenario: Single failed check

- **WHEN** one step fails once
- **THEN** the component may show degraded/pending but is not declared a confirmed outage.

#### Scenario: Confirmed outage and recovery

- **WHEN** a component fails three consecutive checks
- **THEN** it becomes `outage` and an incident opens; after two consecutive passes it returns to `operational` and the incident closes.

#### Scenario: Stale data

- **WHEN** no check has completed for 2.5 intervals
- **THEN** the page shows stale/unknown and never an all-green summary.

### Requirement: Public API

The service SHALL expose `GET /api/status.json`, `GET /api/incidents.json`, `/healthz` and `/readyz`. JSON responses SHALL be bounded, include `generatedAt`, `vantage`, `stale`, and documented status enums. The static site SHALL poll the JSON endpoints at a fixed interval.

#### Scenario: External consumer

- **WHEN** an unauthenticated client requests the status JSON
- **THEN** it receives a bounded snapshot with cache headers and no secrets or raw upstream bodies.

#### Scenario: Polling continuity

- **WHEN** a poll fails or returns no new data
- **THEN** the page keeps the last snapshot, marks it stale when it ages out, and retries on the next interval without claiming a live stream.

### Requirement: Cross-origin access is explicit

The service SHALL allow only configured site origins, echo the matching `Access-Control-Allow-Origin`, set `Vary: Origin`, and MUST NOT require credentials. It MUST NOT serve the site HTML or expose admin actions without a token.

#### Scenario: Allowed Pages origin

- **WHEN** the Pages site requests status JSON
- **THEN** the response carries the allowed origin and works without cookies.

#### Scenario: Foreign origin

- **WHEN** an unlisted origin requests the API
- **THEN** no wildcard CORS access is granted.

### Requirement: Events, alerts and maintenance

The service SHALL store incidents with start/end, severity, source and timeline; automatic incidents MUST NOT claim an unobserved root cause. Confirmed state changes SHALL send one deduplicated webhook alert, suppressed during maintenance, with the status page link and no response bodies or secrets.

#### Scenario: Confirmed outage

- **WHEN** a core component enters outage
- **THEN** one alert is sent and no duplicate is sent until the state materially changes.

#### Scenario: Maintenance

- **WHEN** a maintenance window is active
- **THEN** checks are recorded but no page is sent.

### Requirement: History and backup

The service SHALL retain bounded raw checks, roll up fixed buckets, compute uptime from stored checks, and back up SQLite. A backup MUST be restore-tested before it is claimed recoverable.

#### Scenario: Uptime window

- **WHEN** a visitor selects 30 or 90 days
- **THEN** uptime is computed from stored buckets and maintenance is excluded/labelled.

#### Scenario: Empty history

- **WHEN** a component has no checks
- **THEN** uptime is “—” and no percentage is invented.

#### Scenario: Historical status bucket details

- **WHEN** a visitor hovers, focuses or taps a bucket in the seven-day status timeline
- **THEN** the page shows that bucket's three-hour interval in the visitor's local time with its UTC offset and the worst recorded outcome for that interval; empty or skipped results remain “no data” and no individual check time or latency is invented.

### Requirement: Readiness and external monitoring

The service SHALL expose readiness covering SQLite writability, scheduler heartbeat and last successful check. A separate external uptime check MUST be documented for VPS/service outage; the service MUST NOT claim to alert on its own death.

#### Scenario: Readiness fails

- **WHEN** SQLite is unwritable or the scheduler is stale
- **THEN** readiness fails and the page shows stale/unknown.

#### Scenario: VPS unreachable

- **WHEN** the VPS cannot serve the API
- **THEN** the documented external check alerts, and the static site/download links remain available.
