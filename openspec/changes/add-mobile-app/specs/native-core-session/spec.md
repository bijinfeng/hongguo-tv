# Spec Delta

## MODIFIED Requirements

### Requirement: Native business calls run inside the application

Desktop、TV 与 Android 手机 SHALL execute migrated catalog, guest history, playback and supported account operations in their own process, preserving shared DTOs and stable errors. Unsupported operations SHALL fail explicitly. HTTP preview and technical probe modes MUST be explicitly selected.

#### Scenario: Independent launch

- **WHEN** an installed native application launches with no computer API running and no port reverse
- **THEN** it can search, open details and prepare accessible media using its bundled core
- **AND** supported account actions use the same account-owned core contracts, while unsupported actions report the existing unavailable error without simulated success

### Requirement: Native acceptance preserves approved UI

Native business integrations SHALL reuse approved shared layouts, controls and navigation. Acceptance MUST distinguish fixtures, installed emulator business, real desktop hosts, physical television behavior and Android phone emulator versus physical-device behavior; preview or headless success MUST NOT stand in for independent installation acceptance.

#### Scenario: Native viewing review

- **WHEN** a native business slice is accepted
- **THEN** UI and function evidence cover search, details, viewing, return and restart resume on the applicable host
- **AND** untested physical devices, assistive technology and release signing remain explicit

#### Scenario: Android phone acceptance

- **WHEN** the Android phone target is accepted
- **THEN** the record states the emulator or physical device, Android API level, ABI, appearance, data source and untested boundaries such as physical devices, screen readers or release signing
