# nmr-permeability Delta

## ADDED Requirements

### Requirement: Calculate permeability by Timur and Coates

Core SHALL calculate k = (φ/C)^4 (FFI/BVI)^2 with k in mD, porosity φ in percent and FFI = φ − BVI, and return permeability in m². The coefficient and exponents SHALL be parameters. The result SHALL name the equation, the coefficient and the kind of porosity.

#### Scenario: Reference depth

- **GIVEN** a porosity of 0.20, bound fluid of 0.05 and C of 10
- **WHEN** Core calculates permeability
- **THEN** it returns 144 mD

### Requirement: Calculate permeability by the SDR equation

Core SHALL calculate k = a φ^4 T2LM^2 with k in mD, porosity as a fraction and the logarithmic mean T2 in ms, and return permeability in m². The unit of the coefficient SHALL be stated beside its value.

#### Scenario: Reference depth

- **GIVEN** a porosity of 0.20, a mean T2 of 50 ms and a of 4 mD/ms²
- **WHEN** Core calculates permeability
- **THEN** it returns 16 mD

### Requirement: Derive bound fluid and mean T2 from a spectrum

Core SHALL sum the bins below a declared cutoff as bound fluid. A bin that contains the cutoff SHALL be divided by the share of its logarithmic width, and the result SHALL say so. Mean T2 SHALL be the porosity-weighted logarithmic mean of bin centres. A spectrum without boundaries MUST be refused. An open first bin MUST NOT receive an assumed boundary.

#### Scenario: Cutoff inside a bin

- **GIVEN** a bin from 32 to 64 ms and a cutoff of 33 ms
- **WHEN** bound fluid is calculated
- **THEN** 4.4% of the bin belongs to bound fluid
- **AND** the result reports that the bin was divided

#### Scenario: Unknown relaxation times

- **GIVEN** a spectrum whose boundaries are not known
- **WHEN** it is chosen as the input
- **THEN** the calculation does not start and the reason is named

### Requirement: Leave undefined depths empty

A depth without an input, with nonpositive bound fluid, with bound fluid not less than porosity, with nonpositive T2 or with porosity outside zero to one SHALL have no permeability. Each reason SHALL be counted. Values MUST NOT be clipped or replaced by zero.

#### Scenario: No free fluid

- **GIVEN** a depth where bound fluid equals porosity
- **WHEN** permeability is calculated by Timur and Coates
- **THEN** the depth has no value and is counted under its own reason

### Requirement: Fit the coefficient to core

Core SHALL find the coefficient from the median logarithmic ratio of core and calculated permeability with fixed exponents, and report the number of pairs and of their different depths, the scatter and the correlation of logarithms. Pairs at fewer than five depths MUST NOT give a coefficient that can be applied. The scatter MUST NOT be called an error of prediction.

#### Scenario: One plug measured at several pressures

- **GIVEN** six measurements of one plug and no other core
- **WHEN** the coefficient is fitted
- **THEN** the result has six pairs at one depth and no coefficient

#### Scenario: Core without a relation to the log

- **GIVEN** pairs whose logarithms have a correlation below 0.5
- **WHEN** the coefficient is fitted
- **THEN** the result carries a warning that depths should be matched first
