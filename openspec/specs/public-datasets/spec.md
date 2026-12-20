# public-datasets Specification

## Purpose

Defines read access to published scientific releases and their use in the Studio session.

## Requirements

### Requirement: Explicit public data projection
GeoLab SHALL grant anonymous read access to an explicitly published scientific snapshot while preserving private scientific schema permissions.

#### Scenario: Request a published snapshot
- **GIVEN** the dataset version is in the public catalog and has an explicit database snapshot
- **WHEN** a visitor loads its records without an account
- **THEN** the response contains only that published release and has no public write access

#### Scenario: Catalog withdrawal
- **GIVEN** a snapshot remains stored but its catalog entry is withdrawn
- **WHEN** an anonymous visitor requests a page of the snapshot
- **THEN** the page is no longer readable

### Requirement: Shared loaded datasets
Import SHALL register successfully loaded public datasets and local tables in the shared browser session and SHALL identify their origin in dataset lists.

#### Scenario: Open a public dataset in analysis
- **GIVEN** an anonymous user loads a catalog dataset in Import
- **WHEN** they navigate to Data Explorer or Database Browser
- **THEN** they can select it with a Public label and use the applicable scientific tools

### Requirement: Resolve the pinned public release in Core

Core SHALL retrieve a snapshot only when explicitly called with a dataset ID and version. It SHALL resolve that exact pair from the published catalog and return its source URL, license, attribution, publisher and publication date alongside the records. Requests MUST be read-only and use the public API without an account session.

#### Scenario: The catalog contains multiple versions

- **GIVEN** a published dataset with two versions and distinct provenance for each
- **WHEN** Research requests the earlier version by ID and version
- **THEN** Core returns the exact requested records and metadata, preserving their dataset and version identity

#### Scenario: The requested release was withdrawn

- **GIVEN** the requested version is absent from the public catalog and a newer version is available
- **WHEN** Core attempts the lookup
- **THEN** Core reports that the exact release is unavailable and makes no request for another version

### Requirement: Return a complete validated snapshot

Core SHALL validate the ordered page index and reconcile returned pages and record counts for samples, experiments, results, conditions and fluids. It MUST reject unexpected dataset or version identity and return an error on incomplete or inconsistent input. Records MUST retain original measurement values, units and available source locators.

#### Scenario: A page changes during retrieval

- **GIVEN** an index declares a result page that is missing, malformed, has an unexpected record count, or contains a record from another release
- **WHEN** Core retrieves the snapshot
- **THEN** Core reports a load failure and returns no partially loaded dataset

### Requirement: Replay a pinned example in Research

Research SHALL provide a local example that calls Core to load a pinned release and assemble capillary curves. It MUST document source and data terms, exact release identity, and verifiable outputs. The example SHALL support a synthetic offline replay and require explicit selection of the live data source.

#### Scenario: Replay the example offline

- **GIVEN** the documented locked Research environment and the versioned synthetic fixture
- **WHEN** the notebook executes in a fresh kernel without network access
- **THEN** it verifies the fixture's release identity, provenance and expected curve results
