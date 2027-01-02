# interpretation-table Delta

## ADDED Requirements

### Requirement: Collect interpretation results by beds

Studio SHALL create a table whose rows are beds of a division. A column SHALL take a curve, a model or a calculation with a visible way of averaging, or a formula over other columns. The table SHALL follow changes of its sources. Boundaries, lithology and stratigraphy MUST be edited only in the division.

#### Scenario: Changed boundary

- **GIVEN** a table with porosity
- **WHEN** the user moves a boundary of the division
- **THEN** thickness and porosity of both neighbouring beds are calculated again

### Requirement: Decide on reservoir and fluid by cutoffs

Cutoffs SHALL be set by the user and MUST NOT have default numbers. A bed SHALL be a reservoir when it meets all set conditions. A bed without a value for a condition MUST be undefined. A decision by hand SHALL be marked and SHALL warn when the calculated answer changes later.

#### Scenario: No porosity

- **GIVEN** a cutoff for porosity and a bed without porosity
- **WHEN** the table is calculated
- **THEN** the bed is undefined and is not counted as net thickness

### Requirement: Summarize a well and its formations

Studio SHALL show gross and net thickness and averages of net beds for the well and each stratigraphic unit. Porosity SHALL be weighted by thickness, water saturation by thickness and porosity. The way of averaging permeability MUST be chosen by the user. The thickness behind each average SHALL be shown.

#### Scenario: Two net beds

- **GIVEN** net beds of 2 m and 8 m with porosity 0.1 and 0.2 and water saturation 0.9 and 0.4
- **WHEN** the summary is calculated
- **THEN** net thickness is 10 m, porosity is 0.18 and water saturation is 0.4556 rounded to four digits

### Requirement: Export interpretation results

Studio SHALL export the table as CSV and its numeric columns as stepped curves of LAS. Values set by hand, undefined beds and cutoffs SHALL be recognizable in the CSV export.

#### Scenario: Stepped curve

- **GIVEN** a table with porosity
- **WHEN** it is exported to LAS
- **THEN** every depth of a bed holds the porosity of this bed and other depths hold the null value

### Requirement: Import finished interpretation results

Studio SHALL read a table of beds from CSV or Excel into a new division with its values. Depth unit, quantities and units MUST be confirmed by the user. Gaps SHALL become beds that are not interpreted. Overlapping rows MUST be refused with their numbers. Existing divisions MUST NOT change.

#### Scenario: Overlapping beds

- **GIVEN** a file where row 7 starts above the base of row 6
- **WHEN** the user imports it
- **THEN** rows 6 and 7 are named and no division is created
