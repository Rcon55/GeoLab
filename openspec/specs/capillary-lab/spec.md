# capillary-lab Specification

## Purpose

Работа с загруженными публичными капиллярными кривыми в Capillary Lab.

## Requirements

### Requirement: Browse imported capillary curves
Capillary Lab SHALL let users select an available public dataset and inspect its capillary pressure and saturation observations using the existing experimental curve pairing logic.

#### Scenario: Open a dataset previously added in Import
- **GIVEN** a public dataset containing pressure and saturation results in the browser session
- **WHEN** the user selects it in Capillary Lab
- **THEN** the existing curve chart can display its compatible experimental steps without loading the dataset again

#### Scenario: Dataset unavailable
- **GIVEN** there is no available public dataset
- **WHEN** the user opens Capillary Lab
- **THEN** the Lab offers a link to Import and retains access to the hydrostatic calculation
