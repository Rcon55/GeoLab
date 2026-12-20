## ADDED Requirements

### Requirement: Interactive workspace tables
Each docked table SHALL support column sorting, explicit column filters, visibility and reordering independently of other tables and source data.

#### Scenario: Sort and filter
- **GIVEN** a multi-page table with numeric values in the source decimal convention
- **WHEN** the user filters and sorts a column
- **THEN** the table sorts the matching rows before pagination and reports the matching row count

#### Scenario: Change visible columns
- **GIVEN** a table with several source columns
- **WHEN** the user hides or moves a column
- **THEN** headers and cells follow the new view order while filters still refer to the original source fields
