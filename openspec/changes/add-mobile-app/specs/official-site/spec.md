# Spec Delta

## MODIFIED Requirements

### Requirement: Downloads come from published manifests at build time

The site SHALL read the existing signed release manifests (`latest.json`, `tv-latest.json`, `mobile-latest.json`) as the only source of version, asset URL, size and SHA256. It MUST validate the application ID, version shape, HTTPS asset origin, platform set, SHA256 length and size during the static build. It MUST NOT construct an asset URL by guessing a filename or a tag, and MUST NOT fetch release metadata from the browser at runtime.

#### Scenario: Valid manifest

- **WHEN** the latest desktop, TV and mobile manifests are reachable and pass validation during the build
- **THEN** the generated download page contains their versions, assets, sizes and checksums and links only to the URLs in those manifests.

#### Scenario: Manifest is malformed or has a foreign asset origin

- **WHEN** a manifest has a wrong application ID, non-HTTPS URL, unexpected host, missing SHA256 or non-positive size
- **THEN** the build fails, the previous Pages deployment stays online, and no new page is published with that manifest.

#### Scenario: GitHub is unavailable during the build

- **WHEN** the manifests cannot be fetched during the build
- **THEN** the build fails and the previous validated deployment remains; the site does not publish an empty or fabricated download page.

#### Scenario: Published page becomes old

- **WHEN** a newer release is published after the site build
- **THEN** the page shows its build time and the boundary that version information may not be current, and a scheduled or release-triggered rebuild refreshes it.

### Requirement: Platform support is stated honestly

The download page SHALL only offer platforms present in the build-time manifests. It MUST distinguish stable availability from preview or unverified platform status, and MUST NOT imply that a build passed real-device acceptance because CI produced it. Android phone artifacts MUST be presented separately from Android TV artifacts without implying a shared package or shared update channel.

#### Scenario: Preview-only platform

- **WHEN** a platform build exists but its real-device installation or upgrade acceptance is not recorded
- **THEN** its card is labelled as preview or unverified and includes the relevant installation limitation.

#### Scenario: Missing platform

- **WHEN** a platform key is absent from the manifest
- **THEN** the card is disabled with a plain “暂不可用” state and no dead download control.

#### Scenario: Android phone and Android TV cards

- **WHEN** both mobile and TV manifests are published
- **THEN** the site shows separate Android phone and Android TV download cards with their own versions, sizes, checksums and limitations
