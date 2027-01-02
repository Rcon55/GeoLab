# studio-models Delta

## ADDED Requirements

### Requirement: Offer relative permeability models

The catalog SHALL offer Corey and LET as separate models in a relative permeability group. Inputs SHALL come from a project table or a published dataset. The pair of phases, the phase of the saturation axis and the reference permeability MUST be confirmed before a calculation. A curve SHALL also be available from typed parameters without data.

#### Scenario: Create a Corey model

- **GIVEN** a table with samples, water saturation and relative permeability of water and oil
- **WHEN** the user creates the model and confirms the phases, reference and end points
- **THEN** each experiment gets two exponents and a line over its points

### Requirement: Show the origin and influence of end points

Each residual saturation and end point SHALL show whether it was read from a column, taken from the last point or typed. The page SHALL show how a shift of the residual saturation by 0.02 changes the exponent. Studio MUST NOT fit the residual saturation silently.

#### Scenario: End point from the last point

- **WHEN** the user takes the residual saturation from the last point
- **THEN** the page names this origin and says that the true residual may be lower

### Requirement: Create charts from a relative permeability model

Buttons of the model SHALL create relative permeability against saturation on a linear and on a logarithmic scale, prediction against measurement, and tables. Corey and LET SHALL be comparable on the same points. The comparison SHALL account for the number of parameters. LET SHALL be preferred only when chance alone would give its gain in less than 5% of cases. Otherwise the page SHALL say that Corey is enough.

#### Scenario: Logarithmic chart

- **GIVEN** a calculated model with a zero value
- **WHEN** the user presses the button of the logarithmic chart
- **THEN** measurements are points, the model is a line and the number of hidden zeros is named

### Requirement: Warn about limits of relative permeability data

The page SHALL state that capillary end effects are not corrected and that wettability is not inferred from the curves.

#### Scenario: Open the page

- **WHEN** a relative permeability model is open
- **THEN** the warning about end effects is visible without opening the theory
