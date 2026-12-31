# studio-projects Delta

## ADDED Requirements

### Requirement: Save models with their results

Studio SHALL save every model with its data references, conditions, forms, set and last result in the project file and in the copy of unsaved work. A reopened project SHALL show the result and its charts without running the calculation. A saved result that does not match its data MUST be marked as outdated.

#### Scenario: Reopen without a network

- **GIVEN** a saved project with a calculated J-function model and its chart
- **WHEN** the project is opened without a network connection
- **THEN** the page shows the same parameters and errors and the chart shows the same points and lines
