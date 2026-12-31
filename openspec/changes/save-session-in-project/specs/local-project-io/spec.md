# local-project-io Delta

## ADDED Requirements

### Requirement: Project files with several sources

Core SHALL define version 2 of the portable project for several local tables, pinned public releases and well logs in one file. It MUST preserve source IDs, row ordinals, original cells, reported units, unit mappings, corrections with their history, relations, curve samples and depths.

#### Scenario: Research reads a project of two tables and a log

- **GIVEN** a version 2 file from Studio with two local tables, a well log and a correction
- **WHEN** Research opens it and exports a copy
- **THEN** Research reads original cells, typed values, corrected values and curve samples of each source by its ID
- **AND** Studio reopens the copy with the same objects

### Requirement: Python access to both versions

The Python API SHALL read version 1 and version 2, compute typed values with the same unit rules and copy a version 2 file without loss. A reader that knows only version 1 MUST be able to report the unsupported version.

#### Scenario: Unknown Studio object

- **GIVEN** a version 2 file with a kind of Studio object that Core does not know
- **WHEN** Research reads the data and exports a copy
- **THEN** the data are readable and the unknown object is preserved
