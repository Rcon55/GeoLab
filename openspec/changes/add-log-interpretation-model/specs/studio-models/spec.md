# studio-models Delta

## ADDED Requirements

### Requirement: Interpret the logs of one well

Studio SHALL offer a log interpretation model for an open LAS file. It SHALL take curves with a confirmed quantity and known unit, one depth interval and one set of parameters. The calculation MUST NOT start until the gamma ray lines, the porosity constants and the water parameters are confirmed. Several models of one well SHALL be independent.

#### Scenario: Two intervals of one well

- **GIVEN** a model of an upper interval and its copy
- **WHEN** the user changes the interval and Rw of the copy
- **THEN** the first model and its charts do not change

#### Scenario: A curve without a quantity

- **GIVEN** a file whose resistivity curve has no confirmed quantity
- **WHEN** the model page is open
- **THEN** the page names the missing curve and leads to its declaration

### Requirement: Show calculated curves on depth tracks

A button SHALL create a depth plot with source curves, shale volume, porosity and saturation on declared scales. Calculated curves MUST be labeled as calculated, follow the model and MUST NOT appear among source data.

#### Scenario: Change the shale line

- **GIVEN** a depth plot created from the model with a changed track width or scale
- **WHEN** the user moves the shale line
- **THEN** the calculated curves are updated and the scale stays

### Requirement: Check a log model against its parameters and core

Studio SHALL create a gamma ray histogram with both lines, a density and neutron crossplot, a Pickett plot with saturation lines and a comparison with core porosity. A core point SHALL be compared with the nearest log sample within one step. Depths MUST NOT be shifted.

#### Scenario: Pickett plot

- **GIVEN** a calculated model with a = 1, m = 2 and Rw = 0.1 Ω·m
- **WHEN** the user presses the Pickett button
- **THEN** both axes are logarithmic and the line of Sw = 1 passes through a resistivity of 2.5 Ω·m at a porosity of 0.20

#### Scenario: Core outside the log

- **GIVEN** core points deeper than the last density reading
- **WHEN** the comparison is created
- **THEN** these points are not compared and are counted

### Requirement: Explain the log interpretation

The model SHALL have a theory dialog with every equation, symbols, an example from the shared fixture, limits and references, and short help for every adjustable parameter in both languages, available from the keyboard.

#### Scenario: Help for the shale line

- **WHEN** the user opens the help of the shale line from the keyboard
- **THEN** it names the quantity, its unit, a usual range and the effect on shale volume
- **AND** Escape closes it and returns the focus
