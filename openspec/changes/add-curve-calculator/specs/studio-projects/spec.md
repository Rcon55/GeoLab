# studio-projects Delta

## ADDED Requirements

### Requirement: Keep calculations and interpretation tables in the project

A project file SHALL keep texts of formulas, their inputs, units and language version, and tables with columns, cutoffs and decisions by hand. An unfinished formula SHALL be kept as typed. A damaged reference or a circular connection MUST be refused. Projects without these objects SHALL open as before.

#### Scenario: Open a saved calculation

- **GIVEN** a project with a calculation, a model that reads it and an interpretation table
- **WHEN** it is opened in a clean browser without a network
- **THEN** formulas, curves, the result of the model and the table are the same
