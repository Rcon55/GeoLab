# studio-models Delta

## ADDED Requirements

### Requirement: Read calculated curves in log models

Log models that take shale volume or porosity from another model SHALL also accept a result of a calculation with a declared fitting quantity from the same file. A model by depths SHALL accept a calculation by depths, and a model by beds a calculation of the same division. A model MUST wait for an outdated or failed input and name it.

#### Scenario: Own shale volume

- **GIVEN** a calculation whose result is declared as shale volume
- **WHEN** the user chooses it in a porosity model
- **THEN** porosity is corrected with this curve
- **AND** a later change of the formula calculates porosity again
