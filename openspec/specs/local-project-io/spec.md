# local-project-io Specification

## Purpose

GeoLab products exchange portable project data through a versioned contract owned by Core.

## Requirements

### Requirement: Shared local project IO

Core SHALL provide a supported local API to open and export compatible version 1 project files. Studio and Research SHALL use the same portable data contract. The API MUST preserve source values, units, typed values, conversion status and stable observation identities. It MUST preserve pinned dataset IDs and release versions without performing a network lookup.

#### Scenario: Research works with a Studio export

- **GIVEN** a Studio v1 export with reported units and mapped values including zero, missing and invalid data
- **WHEN** Research opens it with the Core API and re-exports a data-only copy
- **THEN** Research can inspect the original and mapped values and Studio reopens the copy with the same values, units and settings

#### Scenario: Studio opens a project created by Research

- **GIVEN** Research has a synthetic source with explicit units and stable source row IDs
- **WHEN** Research writes the project using the Core API and the user opens it in Studio
- **THEN** Studio can build a workspace over those rows and retains their IDs and unit metadata

### Requirement: Independent module state

Shared project IO MUST allow callers to read portable data without interpreting Studio settings. Data-only copies MUST preserve the Studio payload. Studio SHALL validate that payload when restoring its workspace.

#### Scenario: Another module reads a project with unfamiliar Studio settings

- **GIVEN** a compatible project whose workspace document contains Studio settings unknown to Research
- **WHEN** a Research notebook reads the data and exports a copy
- **THEN** the notebook can read the data and the exported copy preserves the workspace payload

### Requirement: Bounded local file operations

Native and browser adapters MUST keep project data local and support bounded reads and exports. They SHALL report unsupported formats and preserve existing files if validation or export fails.

#### Scenario: Open and export a large source across adapters

- **GIVEN** a compatible synthetic project of at least 3 GiB
- **WHEN** Research opens it, reads a bounded batch and exports it for Studio
- **THEN** Studio can reopen the export and verify the expected rows and observations without an upload or full-file buffering

#### Scenario: Export fails while a prior file exists

- **GIVEN** an existing destination project and an export that fails during staging
- **WHEN** the writer reports the failure
- **THEN** the existing destination remains readable and the writer cleans up its incomplete copy
