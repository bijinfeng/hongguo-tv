# playback-diagnostics Specification

## Purpose

Define observable local-only playback diagnostics: what a playback session reports, how unavailable host metrics are represented, where summaries appear on desktop and TV, and what may never leave the device.

## Requirements

### Requirement: Playback session summary reports observed facts

The system SHALL build one diagnostics summary per playback session from host-observed facts: provider, selected quality, codec, picture size, duration, preparation and host-load timings, first-frame latency, average bitrate and dropped frames where available. Fields the host cannot observe MUST stay absent and render as `—`; the system MUST NOT substitute approximations, zeroes or unrelated events.

#### Scenario: All supported facts are observed

- **WHEN** the host reports all supported facts for a playing representation
- **THEN** the summary shows each value from that same representation

#### Scenario: Optional metrics are unavailable

- **WHEN** the player host cannot report first-frame timing or dropped frames
- **THEN** those fields are absent and display `—` rather than zero

#### Scenario: The representation changes mid-session

- **WHEN** the user switches episode or quality while a session is active
- **THEN** a new session starts for the new representation and late events from the previous one do not change either summary

### Requirement: First-frame latency requires a presented-frame signal

The system SHALL measure first-frame latency from the playback request to a host signal confirming that the first frame was presented, using a monotonic clock. Metadata load MUST be recorded only as host load and MUST NOT be reported as first frame. If playback is paused, switched or left before the first frame is presented, that session MUST NOT report a first-frame latency.

#### Scenario: The host confirms the first presented frame

- **WHEN** a playback request is issued and the host later signals that the first frame was presented
- **THEN** first-frame latency is the elapsed time between them and host load covers only metadata load

#### Scenario: Playback pauses before the first frame

- **WHEN** the user pauses before the host presents the first frame
- **THEN** first-frame latency stays `—` instead of including the paused interval

#### Scenario: Only metadata load is reported

- **WHEN** the host reports metadata load but no presented-frame signal
- **THEN** host load is shown while first-frame latency stays `—`

### Requirement: Average bitrate uses representation length and duration

The system SHALL compute average bitrate as the complete byte length of the selected representation times eight divided by the player-reported duration, and SHALL show it only when both values are available and positive. It MUST be labelled as average encoding bitrate rather than transfer rate. Representations without a known complete length, including segmented media, MUST show `—`.

#### Scenario: Complete length and duration are known

- **WHEN** the host reports the complete byte length and the player reports a positive duration for the same representation
- **THEN** the summary shows the computed average bitrate

#### Scenario: The representation has no single complete length

- **WHEN** the representation is segmented or the host omits its byte length
- **THEN** average bitrate shows `—`

#### Scenario: Duration is unknown

- **WHEN** the player has not reported a positive duration
- **THEN** average bitrate stays `—`

### Requirement: Dropped frames come only from host counters

The system SHALL display dropped frames only as the non-negative count explicitly reported by the player host for the current session. When the host also reports total frames, the summary MAY add the dropped ratio. The system MUST NOT display zero or infer a count when the host does not report the counter.

#### Scenario: The host reports a dropped-frame count

- **WHEN** the host reports a dropped-frame count for the session
- **THEN** the summary shows that exact count and adds a ratio only if total frames are also reported

#### Scenario: No frame counter is exposed

- **WHEN** the host does not expose a frame counter
- **THEN** dropped frames show `—` and are not treated as zero

#### Scenario: The host reports zero dropped frames

- **WHEN** the host explicitly reports zero dropped frames
- **THEN** the summary shows zero

### Requirement: Playback failures record stage and stable code

On failure the system SHALL record the failure stage (preparation, host load or playback) and the product's stable error code. Free text MUST be truncated and sanitized with the existing diagnostic redaction rules before storage. Recording a failure MUST NOT change the player's own retry, recovery or error presentation.

#### Scenario: Preparation fails

- **WHEN** media preparation fails before the video host loads the media
- **THEN** the summary records the preparation stage and its stable code

#### Scenario: Playback fails after loading

- **WHEN** the video host reports an error after the media was loaded
- **THEN** the summary records the playback stage, its stable code and any sanitized short message

#### Scenario: An automatic retry recovers

- **WHEN** the player automatically retries a failure and playback recovers
- **THEN** the summary shows the recovered state while retaining the recorded stage and code

### Requirement: Host exposes representation byte length

The playback host SHALL include an optional complete byte length for the selected representation in its playback information whenever that length is known for a single complete media resource. The HTTP service and embedded native host MUST return the same semantics. The value MUST be omitted for segmented media or when the total length is unknown, and MUST NOT contain upstream URLs or filesystem paths.

#### Scenario: A single complete representation is prepared

- **WHEN** the host prepares a single complete media representation and knows its length
- **THEN** playback information carries that byte length

#### Scenario: The total length is unknown

- **WHEN** the representation is segmented or its total length is unknown
- **THEN** the length field is absent rather than partial or estimated

#### Scenario: The host omits the byte length

- **WHEN** the client talks to a host that does not return the byte length
- **THEN** the client treats average bitrate as unavailable

### Requirement: Player telemetry is optional per platform

First-frame and frame-counter observations SHALL come from the player host and be tied to the current playback session. A host that cannot observe one or both MUST still play media normally and leave those fields absent. Signals arriving late from a previous representation MUST be ignored.

#### Scenario: The platform host observes player telemetry

- **WHEN** the platform host exposes a presented-frame signal or a frame counter
- **THEN** player diagnostics uses those observations for the active session

#### Scenario: The platform host lacks an observation

- **WHEN** the platform host lacks one or both observations
- **THEN** playback behaves unchanged and the corresponding fields stay absent

#### Scenario: A stale signal arrives after a switch

- **WHEN** a signal from an earlier representation arrives after a switch
- **THEN** it is ignored and neither summary changes

### Requirement: Diagnostics stay local and independent of reporting

Playback diagnostics SHALL be stored only on the device using a fixed field allowlist. Stored or displayed records MUST NOT contain media URLs, loopback addresses, local filesystem paths, tokens, account identifiers or content payloads. Playback diagnostics MUST NOT be uploaded automatically and MUST remain independent of the "send diagnostic data" consent and its failure reporting.

#### Scenario: Reporting is off or unavailable

- **WHEN** the user has never enabled reporting or the host has no report channel
- **THEN** playback diagnostics still records summaries locally and nothing leaves the device

#### Scenario: A failure message contains sensitive values

- **WHEN** a failure message contains a signed URL, local path or token
- **THEN** the stored summary and displayed panel contain none of them

#### Scenario: The user turns reporting on

- **WHEN** the user turns reporting on
- **THEN** playback diagnostics is still not posted automatically and only the existing reporting path sends its own events

### Requirement: Local records are bounded and survive restart

The system SHALL retain only a fixed maximum number of finished session summaries locally, discarding the oldest beyond the limit, while the active session lives in memory. Records MUST be stored separately from settings preferences, and unreadable or version-mismatched records MUST be discarded to an empty state. Storage failure MUST NOT interrupt playback or produce a user-facing playback error.

#### Scenario: Summaries survive a restart

- **WHEN** the app restarts after playback sessions were recorded
- **THEN** the diagnostics panel shows the retained local summaries

#### Scenario: The retention limit is exceeded

- **WHEN** more sessions finish than the local limit allows
- **THEN** only the newest fixed number are kept

#### Scenario: Storage is unreadable or fails

- **WHEN** stored records are unreadable or a storage write fails
- **THEN** the app shows an empty or unavailable history without crashing or interrupting playback

### Requirement: Settings presents recent playback summaries

The shared desktop and TV diagnostics panel SHALL show a playback diagnostics section with retained sessions, let the user switch between them, and display status, phase timings, average bitrate, dropped frames, media attributes and the latest error. With no records it MUST show an explanatory empty state. The section SHALL remain available when the host cannot send reports, while the "send diagnostic data" row stays limited to hosts that can report.

#### Scenario: Opening diagnostics after playback

- **WHEN** the user opens diagnostics settings after playback
- **THEN** the playback diagnostics section shows the latest session and allows switching among retained sessions

#### Scenario: No session has been recorded

- **WHEN** no playback session has been recorded
- **THEN** the section explains that nothing has been recorded yet without showing zeroes

#### Scenario: The host cannot send reports

- **WHEN** the host cannot send diagnostic reports
- **THEN** the send-diagnostic-data row is absent while local playback summaries still appear

#### Scenario: Values are unavailable

- **WHEN** a session lacks host-unsupported values
- **THEN** the corresponding rows show `—`

### Requirement: Player presents live session diagnostics

The player's playback settings panel SHALL offer a playback diagnostics entry that opens a read-only live summary of the active session and closes back to the panel. Opening or closing it MUST NOT change playback state or controls. Closing it MUST return focus to the entry, and Back or Escape MUST close only diagnostics before the player's existing back behaviour.

#### Scenario: Opening diagnostics during playback

- **WHEN** the user opens playback diagnostics during playback
- **THEN** the live summary reflects the active session while playback continues unchanged

#### Scenario: Live values update

- **WHEN** a new timing or counter observation arrives while the diagnostics panel is open
- **THEN** the displayed value updates and values for an earlier representation are ignored

#### Scenario: Closing with control or Back

- **WHEN** the user closes the diagnostics panel with its close control or Back/Escape
- **THEN** focus returns to the entry and the existing player shortcuts and return flow resume

#### Scenario: The active session fails

- **WHEN** the active session fails
- **THEN** the live summary shows the failure stage and code while the existing retry or recovery path remains usable

### Requirement: Diagnostics layouts stay readable on desktop, TV and enlarged text

Settings and player diagnostics SHALL stay readable, focusable and non-overlapping on desktop, TV and TV with enlarged text. Numeric values SHALL use localized units and date-time formatting; unavailable values MUST show `—` without a unit; long error text MUST wrap or truncate without covering adjacent rows.

#### Scenario: TV remote navigation

- **WHEN** the user navigates settings or player diagnostics with the TV remote
- **THEN** every session switch and close control is reachable and focus returns correctly

#### Scenario: Enlarged TV text

- **WHEN** TV text is enlarged
- **THEN** labels and values wrap or stack without overlap or clipping

#### Scenario: An unavailable value is displayed

- **WHEN** a value is unavailable
- **THEN** `—` is shown consistently and no misleading unit or zero appears
