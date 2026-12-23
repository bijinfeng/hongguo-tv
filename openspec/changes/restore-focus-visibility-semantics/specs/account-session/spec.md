# Spec Delta

## MODIFIED Requirements

### Requirement: Bounded cancellable login attempts

The system SHALL support QR and phone attempts with local opaque identities, bounded expiry, explicit cancellation and stale-result rejection. QR secrets and internal tickets MUST remain in the core. Window inactivity or backgrounding MUST NOT cancel an active attempt; only explicit cancellation, method or flow replacement, leaving the account flow, or expiry SHALL end it, and stale results MUST NOT replace a newer attempt.

#### Scenario: Refresh supersedes an attempt

- **WHEN** an old attempt completes after refresh, explicit cancellation, leaving the account flow or switching method
- **THEN** it cannot sign in or replace the new attempt

#### Scenario: Window loses focus during login

- **WHEN** a QR or phone login attempt is pending and the window becomes `inactive`
- **THEN** the attempt remains active and can complete after the user returns

#### Scenario: Window is hidden during login

- **WHEN** a QR or phone login attempt is pending and the window becomes `background`
- **THEN** the attempt remains bounded by its original expiry and can complete after returning without being invalidated by visibility
