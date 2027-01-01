# studio-projects Delta

## ADDED Requirements

### Requirement: Keep NMR permeability models in the project

A project file SHALL keep the inputs, parameters, origin of the coefficient, interval and charts of NMR permeability models, and their results when they fit the size limit. A result that does not match its input MUST be marked as outdated. Projects without these models SHALL open as before.

#### Scenario: Open a saved model

- **GIVEN** a project with a Timur and Coates model made from a spectrum and its depth plot
- **WHEN** it is opened in a clean browser without a network
- **THEN** the parameters, the curve and the line of the cutoff are the same
