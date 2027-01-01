# studio-projects Delta

## ADDED Requirements

### Requirement: Keep log models in the project

A project file SHALL keep the parameters, the interval, the inputs and the charts of log models, and their results when they fit the size limit. The link to an input model MUST be kept. A result that does not match its input MUST be marked as outdated or calculated again. Files with J-function models SHALL open as before.

#### Scenario: Open a saved chain

- **GIVEN** a saved project with shale volume, porosity and saturation models that use each other
- **WHEN** it is opened in a clean browser
- **THEN** the pages, parameters, links, curves and tracks are the same
- **AND** a change of the shale line still reaches saturation
