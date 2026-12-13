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
