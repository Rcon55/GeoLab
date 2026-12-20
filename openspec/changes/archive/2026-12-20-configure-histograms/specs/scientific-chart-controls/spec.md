## ADDED Requirements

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
