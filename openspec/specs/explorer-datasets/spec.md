# explorer-datasets Specification

## Purpose

Defines how Data Explorer registers session data, filters selections, overlays series and displays compatible measurement units.

## Requirements

### Requirement: Session data registry
Studio SHALL expose validated imports and authorized release references to analytical modules throughout the browser session.

#### Scenario: Navigate after importing
- **Given** two validated local tables
- **When** the user opens Explorer
- **Then** both tables are available and upload controls appear only in Import

#### Scenario: Database access ends
- **Given** a selected private release
- **When** its session expires or signs out
- **Then** Explorer removes the release and its results

### Requirement: Independent selections
Explorer SHALL support multiple selections with AND-combined conditions, OR-combined category values, explicit numeric interval boundaries and explicit empty-value checks.

#### Scenario: Adjacent intervals
- **Given** two selections on the same source and a record on their shared boundary
- **When** one interval excludes the boundary and the other includes it
- **Then** exactly one selection includes that record

### Requirement: Source-aware overlay
Explorer SHALL plot selections as independent series, retain source and record identity, and convert values only using explicit compatible units.

#### Scenario: Compare two porosity conventions
- **Given** percent and fraction porosity sources with declared units
- **When** the user maps both to a common porosity axis
- **Then** the points use the same canonical scale and retain their source identity

#### Scenario: Pair database scalar fields
- **Given** a database release with missing or ambiguous sample-level observations
- **When** two scalar measurement groups are selected
- **Then** only unambiguous pairs within that release produce points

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
