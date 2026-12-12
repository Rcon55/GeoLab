## ADDED Requirements

### Requirement: Explicit numeric curve color
Curve Plot SHALL offer numeric color from an explicitly selected scalar measurement group with units and linear/log color scale, matched by dataset, release and sample. Missing, ambiguous or invalid values SHALL remain gray without removing the curve or averaging repeats.

#### Scenario: Distinct values and missing property
- **GIVEN** three curves with two unique scalar values and one missing value
- **WHEN** the user selects that measurement group
- **THEN** the curves receive distinct gradient colors or gray for missing, and the legend shows the units, extent and missing count

#### Scenario: Repeated or invalid values
- **GIVEN** duplicate sample results or nonpositive values on a log color scale
- **WHEN** numeric color is applied
- **THEN** the affected curves are marked ambiguous or invalid and stay visible in gray

### Requirement: Independent chart presentation controls
Crossplot and Curve Plot SHALL expose grid visibility, series legend visibility, automatic or manual tick intervals and marginal histogram bin count and thickness. Tick intervals SHALL be expressed in display units or log10 decades, validated against the current range, without changing scientific values or row identities.

#### Scenario: Change scale and histogram appearance
- **GIVEN** a plotted dataset with manually bounded axes
- **WHEN** the user changes grid, tick interval or histogram settings
- **THEN** the plot updates without changing the selected data and invalid tick intervals fall back to automatic with a warning

#### Scenario: Preserve settings in detached window
- **WHEN** a chart is detached or docked
- **THEN** presentation settings remain owned by the same editor instance
