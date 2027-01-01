# studio-models Delta

## ADDED Requirements

### Requirement: Offer permeability models for NMR logs

The catalog SHALL offer permeability by Timur and Coates and permeability by SDR as separate models in an NMR group. Inputs SHALL be curves of an open log file or its assembled spectrum. Presets SHALL only fill the fields. A calculation MUST NOT start until the kind of porosity and the parameters are confirmed.

#### Scenario: Calculate from a spectrum

- **GIVEN** a log file with a spectrum whose boundaries are declared
- **WHEN** the user creates the Timur and Coates model, takes the sandstone preset and confirms it
- **THEN** every suitable depth gets bound fluid, free fluid and permeability

### Requirement: Create charts from an NMR permeability model

Buttons of the model SHALL create a depth plot with the spectrum and its cutoff, porosity with bound fluid, and permeability on a logarithmic scale, and a table. Core SHALL be added when its table is linked to the well. Two models of one file SHALL be comparable on a crossplot of the same depths.

#### Scenario: Depth plot

- **GIVEN** a calculated Timur and Coates model made from a spectrum
- **WHEN** the user presses the button of the depth plot
- **THEN** the spectrum shows a line at the cutoff and permeability has a logarithmic scale
- **AND** the curve is labeled as calculated

### Requirement: Apply a fitted coefficient only on request

The page SHALL show the fitted coefficient beside the number of pairs, the scatter and the correlation. Depth matching that is switched on SHALL be used. The coefficient in use MUST NOT change until the user applies the fitted one, and the change SHALL be reversible.

#### Scenario: Apply the coefficient

- **GIVEN** a linked core table with twenty pairs
- **WHEN** the user applies the fitted coefficient
- **THEN** the curve is recalculated and the page names core as the origin of the coefficient

### Requirement: Warn about fluids and rocks outside the equations

The page SHALL state that gas lowers porosity and permeability by Timur and Coates, that hydrocarbons and filtrate make SDR unreliable, and that neither equation describes fractures and vugs. Studio MUST NOT infer the fluid.

#### Scenario: Open the SDR page

- **WHEN** the page of the SDR model is open
- **THEN** the warning about hydrocarbons is visible without opening the theory
