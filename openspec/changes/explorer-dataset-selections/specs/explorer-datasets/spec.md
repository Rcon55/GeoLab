## ADDED Requirements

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
