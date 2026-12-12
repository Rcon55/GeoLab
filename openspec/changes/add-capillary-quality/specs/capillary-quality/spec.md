## ADDED Requirements
### Requirement: Reusable normalized curve audit
The quality tool SHALL report incomplete, invalid, or ambiguous capillary observations with their experiment, acquisition step, and available source cells.

#### Scenario: Missing pressure
- **GIVEN** a saturation observation without pressure for the same experiment and step
- **WHEN** a caller runs the quality tool
- **THEN** the report flags the missing pair without changing the source values

### Requirement: Quality first in Capillary Lab
Capillary Lab SHALL make quality control its first stage and SHALL enable curve review after the user runs it.

#### Scenario: Prepare for curve analysis
- **GIVEN** a public capillary dataset selected from the browser session
- **WHEN** the user runs the capillary quality check
- **THEN** the quality report appears and the user can open curve review with the same observations
