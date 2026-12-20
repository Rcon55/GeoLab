# capillary-quality Specification

## Purpose

Правила проверки качества капиллярных наблюдений и сохранения результатов в рамках сеанса Studio.

## Requirements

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

#### Scenario: Return to the Lab within one browser session
- **GIVEN** the user has run the check and opened curve review for a selected dataset
- **WHEN** the user visits another Studio module and returns to Capillary Lab
- **THEN** the selected dataset, quality report and current review remain available

### Requirement: Apply the MICP direction check only with confirmed conditions
The audit SHALL check for decreasing mercury saturation only between consecutive MICP drainage steps with increasing pressure, matching series and the same recorded effective condition identity.

#### Scenario: Effective conditions are unknown
- **GIVEN** consecutive MICP drainage steps with increasing pressure and decreasing explicitly identified mercury saturation but no recorded effective condition identity
- **WHEN** a caller runs the capillary quality check
- **THEN** the audit does not compare the direction or infer missing conditions
