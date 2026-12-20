# studio-projects Specification

## Purpose

Portable Studio projects let users resume an analysis from a file stored on their device.

## Requirements

### Requirement: Versioned project file

Studio SHALL offer Open Project and Export Project at `/workspace` for a single checkpointed `.geolab.duckdb` file. The database MUST carry a Studio format identifier and schema version, one source reference, panel definitions and settings, applied filters, explicit units and layout. Local measurements MUST live in separate database tables that preserve original cell strings, column order, the decimal convention and stable row IDs. Dock parameters MUST contain only panel IDs.

#### Scenario: Reopen a local project in a fresh session

- **GIVEN** a synthetic local table containing both empty and zero-valued cells, explicit units, and a workspace with independently configured panels and an applied table filter
- **WHEN** the user exports the project and opens it in a fresh browser context with an empty Studio session
- **THEN** the source values and units, applied filter results, panel settings, order, active tab and workspace height are restored

### Requirement: Source values and typed analytical fields

Studio SHALL preserve original local values and reported units as received. It SHALL persist typed analytical fields using explicit field and unit mappings and retain the link to each source value. Unit-dependent analysis MUST require resolved units. Typed numeric fields MUST distinguish missing or invalid input from a valid zero. Changing a mapping MUST preserve the original values and reported units.

#### Scenario: Convert mapped values and reopen

- **GIVEN** a local pressure column explicitly reported in bar, with cells `1,5`, `0`, an empty cell and an invalid text cell, and an explicit comma decimal convention
- **WHEN** the user maps it to pressure in Pa, exports the project and reopens it
- **THEN** the original cells and unit `bar` are preserved, and the valid typed values are `150000` and `0` Pa
- **AND** the empty and invalid cells remain separately identifiable without contributing numeric values to the analysis

### Requirement: Disk-backed project operations

Studio SHALL use DuckDB-Wasm in a worker with disk-backed project storage. Open and export MUST transfer file data in bounded chunks. Panels MUST query bounded pages, filtered points or aggregates without materializing the complete table in the UI. Studio MUST report when a point limit applies or when the browser cannot complete an operation because of storage, memory or file access limits.

#### Scenario: Analyze and export a multi-gigabyte project

- **GIVEN** a generated project database of at least 3 GiB with multiple experiments, methods and replicate measurements, and a supported desktop browser with sufficient disk space
- **WHEN** the user opens it, inspects the first page, applies a filter, renders a histogram, opens one selected experimental curve, builds a crossplot with explicit method and replicate settings, and exports the project
- **THEN** those operations complete without whole-file buffering or handing a full table to the UI
- **AND** the curve contains the expected measurements in acquisition order within each branch
- **AND** the crossplot contains the expected measurement pairs for the chosen methods and replicate policy, with ambiguous or incompatible observations left unpaired
- **AND** the exported file reopens in a fresh session with the same filter, page results, histogram counts, curve and crossplot results

#### Scenario: Local storage is full during reopen

- **GIVEN** an active workspace and insufficient local disk quota for staging a different project
- **WHEN** the user opens the other project
- **THEN** Studio reports the storage failure, preserves the active workspace and cleans up the incomplete staged file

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
