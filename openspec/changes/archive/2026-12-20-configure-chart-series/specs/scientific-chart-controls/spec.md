## ADDED Requirements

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
