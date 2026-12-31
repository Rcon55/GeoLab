# studio-projects Delta

## ADDED Requirements

### Requirement: Save and reopen the whole session

Studio SHALL save every source, subset, category, correction, relation, chart, screen, arrangement and checkbox set in one version 2 file and SHALL restore them in a fresh browser session. Stable identities of rows, fields and measurements MUST stay the same. Charts without an open tab MUST be saved. Temporary selection, authentication state and caches MUST stay out of the file. A borehole image SHALL be saved as its description and settings, and Studio SHALL ask for its file again.

#### Scenario: Reopen two datasets on one screen

- **GIVEN** a screen with charts of two local tables in two areas, a subset, a category that is off, a chart with its own set and a closed chart
- **WHEN** the user saves the project and opens it in a fresh browser profile
- **THEN** the tree, the arrangement, axes, colors, point counts and own sets are the same
- **AND** the closed chart opens from the tree with its settings

#### Scenario: Corrections and a relation

- **GIVEN** a corrected value with a reason, an undone correction and a relation of two tables
- **WHEN** the project is saved and reopened
- **THEN** the original and corrected values, the history and redo are available and linked selection works

#### Scenario: Well logs

- **GIVEN** a LAS log with declared quantities, a spectrum and a borehole image on the tracks
- **WHEN** the project is saved and reopened
- **THEN** the curves, gaps and tracks are the same
- **AND** the image track asks for its file and rejects a different one

### Requirement: Replace the session only after a complete restore

Studio SHALL validate the whole file and prepare the new session before it replaces the open one. A damaged file, an unsupported version, a broken reference, exhausted storage or cancellation MUST leave the open session unchanged and state the reason.

#### Scenario: Damaged copy

- **GIVEN** an open session with unsaved charts and a damaged project file
- **WHEN** the user opens the file
- **THEN** Studio reports the damage and every object of the session stays

### Requirement: Public releases of a project

A project SHALL store each public release as an exact dataset ID and version and load them only after an explicit user action. When a release is unavailable, Studio SHALL offer to open the rest of the project. Charts of that release MUST state the reason, and saving again MUST keep the reference and these charts. Another version MUST NOT be substituted.

#### Scenario: One release is unavailable

- **GIVEN** a project with a local table and a release that was withdrawn
- **WHEN** the user opens the project without that release and saves it
- **THEN** charts of the local table work
- **AND** the saved file still holds the release reference and its charts

### Requirement: Open version 1 projects

Studio SHALL open a version 1 file on screens when its data fit the import limits and every setting has a counterpart. Otherwise Studio SHALL open it in the previous project window and state why. The version 1 file MUST stay unchanged, and the first save of a converted project SHALL ask for a new file.

#### Scenario: Convert a small project

- **GIVEN** a version 1 file with a local table, a filtered table panel and a crossplot
- **WHEN** the user opens it
- **THEN** both panels stand on a screen with the same rows, units, axes and filter
- **AND** saving asks for a file and the original file has the same bytes

#### Scenario: Large project

- **GIVEN** a version 1 file with more rows than the import limit
- **WHEN** the user opens it
- **THEN** it opens in the previous window with the reason
- **AND** its panels work as before

### Requirement: Recover unsaved work

Studio SHALL keep unsaved work in local browser storage and offer to restore or delete it at the next start. The copy MUST be deleted after a successful save, New project or refusal, and MUST NOT leave the device. A second tab MUST NOT offer work that is open in another tab. When storage is unavailable, Studio SHALL say that recovery is off and keep working.

#### Scenario: The tab closes unexpectedly

- **GIVEN** an unsaved chart whose axis changed more than two seconds ago
- **WHEN** the tab closes without saving and the user opens Studio again
- **THEN** Studio shows the time of the copy and restores the chart on request

#### Scenario: Delete the copy

- **GIVEN** an offer to restore unsaved work
- **WHEN** the user chooses Delete
- **THEN** the copy is removed from browser storage and is not offered again
