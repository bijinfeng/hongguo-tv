# official-site Specification

## Purpose
Provide a public static website that tells users what the client is, which builds actually exist, and how to install them, without becoming a web client, a second source of release metadata, a server-dependent runtime on the Pages origin, or an entry point to the maintainer-only status service.

## Requirements

### Requirement: Downloads come from published manifests at build time

The site SHALL read the existing signed release manifests (`latest.json`, `tv-latest.json`) as the only source of version, asset URL, size and SHA256. It MUST validate the application ID, version shape, HTTPS asset origin, platform set, SHA256 length and size during the static build. It MUST NOT construct an asset URL by guessing a filename or a tag, and MUST NOT fetch release metadata from the browser at runtime.

#### Scenario: Valid manifest

- **WHEN** the latest desktop and TV manifests are reachable and pass validation during the build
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

The download page SHALL only offer platforms present in the build-time manifests. It MUST distinguish stable availability from preview or unverified platform status, and MUST NOT imply that a build passed real-device acceptance because CI produced it.

#### Scenario: Preview-only platform

- **WHEN** a platform build exists but its real-device installation or upgrade acceptance is not recorded
- **THEN** its card is labelled as preview or unverified and includes the relevant installation limitation.

#### Scenario: Missing platform

- **WHEN** a platform key is absent from the manifest
- **THEN** the card is disabled with a plain “暂不可用” state and no dead download control.

### Requirement: Static hosting boundaries

The site SHALL run on GitHub Pages as static HTML, CSS, JavaScript and assets. It MUST NOT require server-side rendering, Server Islands, API routes, cron jobs, a database or server-side secrets on the Pages origin. It MUST NOT publish, embed or link to the maintainer-only status service.

#### Scenario: Pages-only deployment

- **WHEN** the site is built and deployed to GitHub Pages
- **THEN** home, download and FAQ content is served from static files without a status-service origin or runtime request.

#### Scenario: Internal status service unavailable

- **WHEN** the internal VPS status service cannot be reached
- **THEN** the site is unchanged and its home, download and FAQ pages remain fully usable.

### Requirement: Public pages work without client-side JavaScript

The home, download and FAQ pages SHALL render their primary content and download links in the initial static HTML. The site MUST NOT require client-side JavaScript to reveal a status page, status link or status snapshot.

#### Scenario: JavaScript unavailable on download

- **WHEN** the download page is loaded with scripting disabled
- **THEN** the version, checksums and at least one direct download link per platform remain readable and operable.

### Requirement: Accessible and responsive presentation

Every page SHALL meet keyboard operation, visible focus, heading order, text contrast and reduced-motion requirements. Layouts MUST be usable at 390, 768, 1024 and 1440 CSS pixels without horizontal overflow.

#### Scenario: Keyboard-only visitor

- **WHEN** a visitor navigates the header, download selector and checksum copy by keyboard
- **THEN** focus is visible, every action is reachable, and no action depends on hover.

#### Scenario: Reduced motion

- **WHEN** the visitor prefers reduced motion
- **THEN** live indicators and page entrances stop looping or translating while state changes remain visible.

### Requirement: Security and privacy boundaries

The site SHALL serve no third-party scripts, fonts, analytics or images, and SHALL not store personal data for download browsing. External download links MUST use HTTPS. The static site MUST contain no server secrets and MUST NOT contain an internal status URL, status API origin, admin token or agent token.

#### Scenario: Page source inspection

- **WHEN** a visitor inspects a rendered page
- **THEN** no credential, GitHub token, alert webhook, admin token, agent secret or internal status endpoint appears in HTML, JSON or client bundles.

### Requirement: Brand and legal boundaries are explicit

The site SHALL include the project licence, third-party notice entry point and a plain statement that the client is not operated by the upstream content platform. Brand assets MUST only be published after authorization; if authorization is not confirmed, the site uses a text wordmark instead of the application icon.

#### Scenario: Brand authorization absent

- **WHEN** the application icon has not been cleared for public site use
- **THEN** the production build uses the text wordmark and does not ship the icon as a logo or social image.
