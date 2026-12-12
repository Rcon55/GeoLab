## ADDED Requirements

### Requirement: Independent display units
Declared measurements SHALL use canonical internal units and SHALL support independent compatible display units for each crossplot axis. The unit system SHALL provide defaults for crossplot axes and mapped table columns.

#### Scenario: Compare different original units in a third display unit
- **Given** two mapped pressure columns recorded in bar and psi
- **When** a shared pressure axis is displayed in standard atmospheres
- **Then** both series use atmospheres and their original values and identities remain intact

#### Scenario: Switch display system
- **Given** a filtered selection with mapped depth and pressure
- **When** the user switches from Metric oilfield to US oilfield
- **Then** the mapped table uses feet and psi
- **And** filter membership remains the same
