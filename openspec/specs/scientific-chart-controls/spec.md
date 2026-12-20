# scientific-chart-controls Specification

## Purpose

Defines supported plot presentation controls and histogram comparisons while preserving measurement identity.

## Requirements

### Requirement: Swap Cartesian chart axes
Crossplot and Curve Plot SHALL provide a single action to swap X and Y with their associated axis settings.

#### Scenario: Transpose a configured plot
- **GIVEN** X and Y represent different measurements with different scales, bounds or units
- **WHEN** the user swaps X and Y
- **THEN** the measurements and their axis-specific settings change places while retaining their data and series identity

#### Scenario: Transpose multiple selections
- **GIVEN** an Explorer overlay uses per-selection source mappings
- **WHEN** the user swaps the axes
- **THEN** the Explorer swaps the source mappings and display units for all selections and shows the transposed overlay

### Requirement: Per-series appearance
Crossplot and Curve Plot SHALL allow each visible series to override its legend label, marker shape, size, opacity and color. Curve Plot SHALL also allow independent line widths. A reset SHALL restore the selected series to chart-wide defaults.

#### Scenario: Edit a single series
- **GIVEN** a chart displays two series
- **WHEN** a user renames or styles one series
- **THEN** only that series uses the override and retains its data identity and points

#### Scenario: Restore a temporarily hidden series
- **GIVEN** a series has an override
- **WHEN** a filter hides it and the user restores it
- **THEN** the series keeps its override

#### Scenario: Numeric curve colors
- **GIVEN** a curve has a manual color override
- **WHEN** the user chooses a numeric color property
- **THEN** the curve uses the numeric scale until numeric coloring is turned off

### Requirement: Histogram scales and comparisons
Histograms SHALL provide linear and logarithmic X and count axes, manual X limits, adjustable bar gaps, grouped bars, and optional per-group cumulative percentages.

#### Scenario: Geometric bins
- **GIVEN** the selected measurement includes zero and positive values across several orders of magnitude
- **WHEN** the user enables logarithmic X
- **THEN** bins are equally spaced in log space and zero is reported as excluded

#### Scenario: Compare two groups
- **GIVEN** the user selects two distinct category values
- **WHEN** the groups are plotted
- **THEN** their bars occupy separate slots in each shared bin and the configured gaps are applied

#### Scenario: Cumulative percent
- **GIVEN** two groups have unequal sample counts within the X range
- **WHEN** cumulative curves are enabled
- **THEN** each group uses its own count as denominator, ending at 100 percent on a separate linear axis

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
