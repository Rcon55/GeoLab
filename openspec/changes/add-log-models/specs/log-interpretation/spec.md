# log-interpretation Delta

## ADDED Requirements

### Requirement: Calculate shale volume from gamma ray

Core SHALL calculate the gamma ray index between a declared clean line and a declared shale line and convert it by a linear, Larionov (Tertiary or older rocks), Clavier or Stieber relation. The shale line MUST be above the clean line. Core SHALL count samples outside the lines. It MUST NOT choose the lines itself.

#### Scenario: Five relations

- **GIVEN** a clean line of 30 gAPI, a shale line of 120 gAPI and a reading of 75 gAPI
- **WHEN** shale volume is calculated
- **THEN** the linear relation gives 0.5, Larionov 0.216 for Tertiary and 0.33 for older rocks, Clavier 0.307 and Stieber 0.25

#### Scenario: Readings outside the lines

- **GIVEN** readings below the clean line and above the shale line
- **WHEN** shale volume is calculated
- **THEN** they get 0 and the value of the relation at an index of 1
- **AND** both groups are counted in the report

### Requirement: Calculate total and effective porosity

Core SHALL calculate porosity from density, from sonic by the Wyllie equation, or from density and neutron together, with shale volume at the same depths or without a shale correction. Matrix, fluid and shale values MUST be declared. Total and effective porosity MUST have different names. A value outside the open range from 0 to 1 MUST NOT be replaced: the depth has no porosity and the reason is counted.

#### Scenario: Density porosity

- **GIVEN** a matrix of 2.65 g/cm³, a fluid of 1.00 g/cm³ and a density of 2.32 g/cm³
- **WHEN** porosity is calculated without shale
- **THEN** total and effective porosity are 0.20

#### Scenario: Shale takes all the porosity

- **GIVEN** a depth where the shale correction is larger than total porosity
- **WHEN** the model is calculated
- **THEN** effective porosity has no value there and the reason is counted

### Requirement: Calculate water saturation

Core SHALL offer the Archie equation with total porosity and the Simandoux (1963) equation with effective porosity, shale volume and shale resistivity. Porosity and shale volume SHALL be inputs, so that a curve of any origin can be used. The result SHALL name the equation. Saturation above one MUST be kept, marked and counted.

#### Scenario: Hand calculation

- **GIVEN** porosity 0.20, a = 1, m = n = 2, Rw = 0.1 Ω·m and Rt = 10 Ω·m
- **WHEN** saturation is calculated without shale
- **THEN** both equations give 0.5
- **AND** with a shale volume of 0.2, the same effective porosity and a shale resistivity of 4 Ω·m Simandoux gives 0.441

#### Scenario: Wrong water resistivity

- **GIVEN** a water-bearing interval and a resistivity of water that is too high
- **WHEN** saturation is calculated
- **THEN** values above one stay above one and their number is reported

### Requirement: Explain every missing value

For each calculated curve and depth Core SHALL give a value or one reason. Missing and nonpositive inputs MUST NOT be replaced by a small number, interpolated or taken from a neighboring depth. Results SHALL have the depths of the source.

#### Scenario: A gap in resistivity

- **GIVEN** an interval with porosity and without resistivity
- **WHEN** saturation is calculated
- **THEN** it is absent there with its reason and present at the other depths

### Requirement: Suggest water resistivity from a water-bearing interval

Core SHALL calculate apparent water resistivity φt^m · Rt / a in an interval that the user names as water-bearing, for samples below a declared shale volume, and report its median, spread and number of samples. It MUST NOT be used in the model without an action of the user.

#### Scenario: Clean water sand

- **GIVEN** synthetic water-bearing samples made with Rw = 0.07 Ω·m
- **WHEN** the suggestion is calculated
- **THEN** its median is 0.07 Ω·m and the model keeps the entered value
