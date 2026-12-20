## ADDED Requirements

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
