# Spec Delta

## MODIFIED Requirements

### Requirement: Owned current input suggestions

The app SHALL debounce committed nonempty input by 240ms and request typed suggestions only while the search interaction owns the current input. Composition, empty/over-100-scalar/control input, dismissal, navigation, real background and disposal MUST cancel pending work and ignore late results. A visible `inactive` window MUST NOT cancel or clear owned suggestions. Escape/back, outside press and Tab dismiss without stealing focus; failures never block ordinary search.

#### Scenario: Superseded or composing input

- **WHEN** an input method is composing, a query changes or the interaction loses ownership
- **THEN** no obsolete result opens suggestions, navigates or changes focus; committed input may start one current request after the debounce

#### Scenario: Window loses focus while suggestions are pending

- **WHEN** the window lifecycle becomes `inactive` while the search interaction still owns the page and input
- **THEN** pending suggestions may finish and remain available when the window returns to `active`

#### Scenario: Real background cancels pending suggestion work

- **WHEN** the window lifecycle becomes `background` or the search interaction is dismissed or left
- **THEN** pending suggestion timers and reads are cancelled and late results cannot change the draft or focus
