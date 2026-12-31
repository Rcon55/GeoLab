# studio-projects Delta

## ADDED Requirements

### Requirement: Keep log interpretation in the project

A project file SHALL keep the parameters, the interval and the charts of a log interpretation model, and its result when it fits the size limit. A result that does not match its input MUST be marked as outdated or calculated again. Files with J-function models SHALL open as before.

#### Scenario: Open a saved interpretation

- **GIVEN** a saved project with a log interpretation and its depth plot
- **WHEN** it is opened in a clean browser
- **THEN** the page, parameters, curves and tracks are the same
