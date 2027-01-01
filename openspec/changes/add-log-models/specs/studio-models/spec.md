# studio-models Delta

## ADDED Requirements

### Requirement: Offer separate models for well logs

The catalog SHALL offer shale volume from gamma ray, porosity from density, porosity from density and neutron, porosity from sonic, and water saturation as separate models in groups by measurement. Each SHALL have its own page, parameters and result, and take curves of one open LAS file with a confirmed quantity and known unit, and one depth interval. A calculation MUST NOT start until the parameters are confirmed.

#### Scenario: Only saturation

- **GIVEN** a file with resistivity and a ready porosity curve with a declared quantity
- **WHEN** the user creates the water saturation model without shale
- **THEN** it is calculated without a shale volume model and a porosity model

#### Scenario: A curve without a quantity

- **GIVEN** a file whose resistivity curve has no confirmed quantity
- **WHEN** the page of the saturation model is open
- **THEN** the page names the missing curve and leads to its declaration

### Requirement: Offer undeclared curves with a mark

A log model SHALL offer a curve without a declared quantity with a mark when its unit belongs to the needed quantity alone, as gAPI, g/cm³ and µs/ft do. Choosing it on the page declares it for this model. A curve in percent or fractions MUST have a declared quantity.

#### Scenario: A gamma ray curve without a quantity

- **GIVEN** a file whose curve in gAPI has no declared quantity
- **WHEN** the page of the shale volume model is open
- **THEN** the curve is offered as not declared and is not chosen for the user

#### Scenario: A neutron curve without a quantity

- **GIVEN** a file whose neutron curve in fractions has no declared quantity
- **WHEN** the page of the density and neutron porosity is open
- **THEN** the curve is not offered and the page says that a declared quantity is needed

### Requirement: Use the result of one model in another

A model SHALL take shale volume or porosity from another model of the same file or from a curve of the file. The page SHALL name the source. When the input model changes, dependent models SHALL be marked as outdated and calculated after it. Deleting an input model SHALL need consent that names the dependent models. A depth without a value in the input MUST have no value in the result, with a reason.

#### Scenario: Change the shale line

- **GIVEN** a saturation model that uses a porosity model, which uses a shale volume model
- **WHEN** the user moves the shale line in the shale volume model
- **THEN** porosity and then saturation are calculated again
- **AND** their charts keep the settings of the user

#### Scenario: One shale volume for two porosities

- **GIVEN** a density porosity and a sonic porosity with the same shale volume model
- **WHEN** the user changes the matrix density of the first one
- **THEN** the shale volume and the second porosity do not change

#### Scenario: Delete the input

- **GIVEN** a porosity model that uses a shale volume model
- **WHEN** the user deletes the shale volume model and agrees
- **THEN** the porosity model keeps its last result marked as outdated and asks for a new input

### Requirement: Show calculated curves on depth tracks

A button of each log model SHALL create a depth plot with its input and calculated curves on declared scales. For water saturation the plot SHALL show the whole chain. Calculated curves MUST be labeled as calculated, follow the model and MUST NOT appear among source data.

#### Scenario: Depth plot of saturation

- **GIVEN** a calculated chain of three models
- **WHEN** the user presses the depth plot button of the saturation model
- **THEN** gamma ray, resistivity, porosity logs, shale volume, porosity and saturation stand on one depth scale

### Requirement: Check a log model against its parameters and core

Studio SHALL create a gamma ray histogram with both lines from the shale volume model, a density and neutron crossplot and a comparison with core porosity from a porosity model, and a Pickett plot with saturation lines from the saturation model. A core point SHALL be compared with the nearest log sample within one step. Depths MUST NOT be shifted.

#### Scenario: Pickett plot

- **GIVEN** a calculated saturation model with a = 1, m = 2 and Rw = 0.1 Ω·m
- **WHEN** the user presses the Pickett button
- **THEN** both axes are logarithmic and the line of Sw = 1 passes through a resistivity of 2.5 Ω·m at a porosity of 0.20

#### Scenario: Core outside the log

- **GIVEN** core points deeper than the last density reading
- **WHEN** the comparison is created
- **THEN** these points are not compared and are counted

### Requirement: Explain each log model

Each kind of log model SHALL have a theory dialog with its equations, symbols, an example from the shared fixture, limits and references, and short help for every adjustable parameter in both languages, available from the keyboard.

#### Scenario: Help for the shale line

- **WHEN** the user opens the help of the shale line from the keyboard
- **THEN** it names the quantity, its unit, a usual range and the effect on shale volume
- **AND** Escape closes it and returns the focus
