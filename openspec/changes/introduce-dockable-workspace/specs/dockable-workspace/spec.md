## ADDED Requirements

### Requirement: Dockable analysis panels
The Studio SHALL offer multiple independent panel instances of supported chart and table types in a session workspace, with add, close, tab, split, move and resize operations.

#### Scenario: Independent panels
- **GIVEN** a loaded local table
- **WHEN** the user adds a second crossplot as a tab and changes its axes
- **THEN** the first crossplot retains its own settings and closing the second does not close the first

#### Scenario: Dock and resize
- **WHEN** a user adds a split or drags a tab or divider
- **THEN** panels are rearranged or resized without altering the source data

### Requirement: Explicit source scope
The workspace SHALL use one explicit local dataset revision or one authenticated release selection without implicit upload, averaging, or inferred curve grouping.

#### Scenario: Local table
- **WHEN** the user opens a workspace with a generic CSV
- **THEN** crossplot, histogram and table panels are available and structured curve creation is disabled with an explanation

#### Scenario: Structured release
- **GIVEN** an authenticated release with compatible experiment steps
- **WHEN** the user opens the dockable workspace
- **THEN** curves use existing experiment and step pairing and scalar panels use only the explicit unambiguous sample pair, if available

#### Scenario: Source lifecycle
- **WHEN** a local source is cleared or replaced, or the authenticated session is ended
- **THEN** the corresponding workspace and source references are discarded without persistent storage or transfer

### Requirement: Session-only workspace
The workspace SHALL retain local panel instances during in-app navigation, follow the selected Studio theme and explicitly state that layouts and settings are not saved across reloads.

#### Scenario: Navigate and return
- **WHEN** a user navigates away from a local workspace and returns without changing the dataset
- **THEN** its open panels remain available

#### Scenario: Panel limit
- **WHEN** a user attempts to create more than 12 open panels
- **THEN** creation is prevented with a clear message and closing a panel permits another
