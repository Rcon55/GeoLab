# curve-calculator Delta

## ADDED Requirements

### Requirement: Calculate curves by own formulas

Core SHALL calculate named lines of a formula over curves of one log. Python and TypeScript MUST give equal results on the shared fixture within its stated tolerance. A formula MUST NOT reach the network, files or code of the page.

#### Scenario: Several lines

- **GIVEN** a log with a density of 2.32 g/cm³ at a depth
- **WHEN** the lines are `phi = (2.65 - RHOB) / 1.65` and `half = phi / 2`
- **THEN** both curves have a value at this depth and `phi` is 0.2

#### Scenario: Mistake in one line

- **GIVEN** three lines where the second one has no closing bracket and the third does not use it
- **WHEN** the formula is calculated
- **THEN** the message names the second line
- **AND** the first and the third line have results

### Requirement: Keep missing and impossible values empty

A missing input, division by zero, a root of a negative number and a logarithm of a number that is not positive SHALL give no value. They MUST NOT become zero. Studio SHALL count depths without input apart from depths where the formula gives no value. Values MUST NOT be clipped unless the formula says so.

#### Scenario: Negative porosity

- **GIVEN** a depth where `phi` is −0.01
- **WHEN** `x = ln(phi)` is calculated
- **THEN** `x` is empty at this depth and the depth is counted as one where the formula gives no value

### Requirement: Bind names to curves and units

Every input name SHALL be bound to the identity of a curve, a model or another calculation. Studio SHALL convert the input to the unit chosen for the formula. Several possible curves MUST be resolved by the user. An unknown unit MUST be marked.

#### Scenario: Another unit in the file

- **GIVEN** a formula written for g/cm³ and a curve in kg/m³
- **WHEN** the curve is bound to the name
- **THEN** the result equals the result for the same curve in g/cm³

### Requirement: Use calculated curves everywhere

Calculated curves SHALL be available on depth tracks, in charts, tables, readings and exports as derived curves. Curves of the file MUST stay unchanged. A change of an input SHALL calculate dependent objects again. A circular connection MUST be refused with the names of its members.

#### Scenario: Circular connection

- **GIVEN** a calculation that reads a porosity model
- **WHEN** the user chooses this calculation as an input of the same model
- **THEN** the choice is refused and nothing changes

### Requirement: Make curves with one value for a bed

Functions of a bed SHALL give one value for all depths of a bed by the reading rules of its division. Depths outside beds SHALL be empty. Inputs with different depth matches MUST be refused with the reason.

#### Scenario: Mean of a bed

- **GIVEN** a bed from 100 to 110 m with readings of `phi`
- **WHEN** `phi_bed = mean(phi)` is calculated
- **THEN** every depth of the bed has the same value as the mean reading of `phi` in the division

### Requirement: Calculate by readings of beds

A calculation SHALL optionally read the readings of a division in place of depths, with values set by hand. The page and the description of an exported curve MUST say whether values were averaged before or after the formula.

#### Scenario: Reading set by hand

- **GIVEN** a calculation by readings where the user changed the resistivity of one bed
- **WHEN** it is calculated
- **THEN** this bed uses the changed value and is marked

### Requirement: Set numbers by stratigraphic unit

A named number of a calculation SHALL have a common value and optional values for stratigraphic units. A depth without any of them SHALL give no value with a reason.

#### Scenario: Two formations

- **GIVEN** a cementation exponent of 2 in general and 1.8 for one formation
- **WHEN** the calculation runs through both formations
- **THEN** depths of this formation use 1.8 and the others use 2
