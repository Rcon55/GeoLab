# Studio Projects

## Purpose

Portable Studio projects let users resume an analysis from a file stored on their device.

## ADDED Requirements

### Requirement: Versioned project file

Studio SHALL offer explicit Open Project and Export Project actions at `/workspace`. The file MUST carry a format identifier and version, one source reference, panel IDs and definitions, per-panel settings, applied filters, explicit units and the dock layout. The local table MUST be embedded as a separate payload with its original cell strings, column order and decimal convention. Dock parameters MUST contain only panel IDs.

#### Scenario: Reopen a local project in a fresh session

- **GIVEN** a synthetic local table containing both empty and zero-valued cells, explicit units, and a workspace with independently configured panels and an applied table filter
- **WHEN** the user exports the project and opens it in a fresh browser context with an empty Studio session
- **THEN** the source values and units, applied filter results, panel settings, order, active tab and workspace height are restored

### Requirement: Private project file operations

Export and local reopen MUST run on-device without transmitting project contents or workspace state. The file MUST exclude authentication state, runtime caches and temporary selection.

#### Scenario: Export and reopen a local project with an authenticated Studio session

- **GIVEN** a local workspace with a highlighted row and an authenticated session in another Studio module
- **WHEN** the user exports the project and reopens it locally
- **THEN** the file contains no credentials, runtime caches or temporary selection
- **AND** neither file action triggers a network request

### Requirement: Resolve pinned public releases

A public source reference MUST identify the exact catalog dataset ID and version. With the user's explicit action, Studio SHALL resolve only that version through the existing public catalog and read API. It MUST keep project data and settings out of requests. If the version is withdrawn, unlisted or temporarily unreachable, Studio SHALL show the unresolved reference and keep the active workspace available. It MUST never substitute another release.

#### Scenario: Reopen a pinned release when a newer version exists

- **GIVEN** the project pins a public dataset version and that version and a newer version are both published
- **WHEN** the user opens the file and chooses to load the pinned release
- **THEN** Studio restores the project from the pinned version
- **AND** requests carry only the public lookup and snapshot parameters

#### Scenario: The pinned release is unavailable

- **GIVEN** the project pins a version that is unavailable and another workspace is open
- **WHEN** the user tries to reopen the project
- **THEN** Studio identifies the unavailable version and keeps the open workspace intact

### Requirement: Atomic project restore

Studio SHALL validate format, supported version, source, panel references, settings and layout before replacing the active workspace. Invalid or unsupported files and failed view initialization MUST leave the active workspace and session sources intact. Studio SHALL display an actionable error and let the user choose another file or retry a temporary failure.

#### Scenario: Unsupported project version

- **GIVEN** a working workspace and a valid project header with a future schema version
- **WHEN** the user opens the file
- **THEN** Studio reports the unsupported version and preserves the active workspace

#### Scenario: Layout or restore failure

- **GIVEN** a working workspace and a file with a broken panel reference or a view that fails to initialize
- **WHEN** the user opens the file
- **THEN** Studio reports the failure, preserves all active panel settings and adds no source to the session
