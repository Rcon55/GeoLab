## ADDED Requirements

### Requirement: Linked workspace rows
Crossplots and tables SHALL share a selection scoped to the current workspace source. Sorting, filtering, pagination and chart axes SHALL preserve the identity of selected rows.

#### Scenario: Select in either direction
- **GIVEN** a Crossplot and table use the same source
- **WHEN** a user brushes points or checks a table row
- **THEN** matching points and rows are highlighted in all compatible panels

#### Scenario: Classify a selection
- **GIVEN** at least one row is selected
- **WHEN** the user assigns a named color category
- **THEN** the assigned rows use that color in all Crossplots and retain the category when selection is cleared
