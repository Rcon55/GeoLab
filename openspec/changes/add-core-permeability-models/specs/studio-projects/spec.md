# studio-projects Delta

## ADDED Requirements

### Requirement: Keep permeability models in the project

A project file SHALL keep the inputs, limits, chosen class, interval and charts of permeability models, and their results when they fit the size limit. A result that does not match its input MUST be marked as outdated. Projects without these models SHALL open as before.

#### Scenario: Open a saved model

- **GIVEN** a project with an FZI model, its charts and a permeability curve
- **WHEN** it is opened in a clean browser without a network
- **THEN** the page, classes, charts and the curve are the same
