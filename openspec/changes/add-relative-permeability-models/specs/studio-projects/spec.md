# studio-projects Delta

## ADDED Requirements

### Requirement: Keep relative permeability models in the project

A project file SHALL keep the inputs, phases, reference, end points with their origin, parameters and charts of relative permeability models, and their results when they fit the size limit. A result that does not match its input MUST be marked as outdated. Projects without these models SHALL open as before.

#### Scenario: Open a saved model

- **GIVEN** a project with a calculated Corey model and its chart
- **WHEN** it is opened in a clean browser without a network
- **THEN** the parameters, points and lines are the same
