# dockable-workspace Specification

## Purpose

Defines the Studio tabbed workspace, its chart controls, interactive tables and linked selection.

## Requirements

### Requirement: Shared chart settings
The workspace SHALL provide one persistent, collapsible settings panel for all open chart instances. The user SHALL be able to choose a chart by its panel title. Collapsing or switching the panel SHALL preserve each chart's configuration.

#### Scenario: Switch between chart instances
- **GIVEN** two Crossplots and a Histogram are open in one workspace
- **WHEN** the user edits a Crossplot, then chooses another chart in the settings panel
- **THEN** the second chart shows its own controls and the first chart retains its changes

#### Scenario: Minimize, restore and close charts
- **GIVEN** the shared panel is open
- **WHEN** the user minimizes it
- **THEN** the restore control remains available and the plots stay open
- **AND** when the selected chart closes, the panel offers another chart or an empty state

### Requirement: Linked workspace rows
Crossplots and tables SHALL share a selection scoped to the current workspace source. Sorting, filtering, pagination and chart axes SHALL preserve the identity of selected rows.

#### Scenario: Select in either direction
- **GIVEN** a Crossplot and table use the same source
- **WHEN** a user brushes points or checks a table row
- **THEN** matching points and rows are highlighted in all compatible panels

#### Scenario: Classify a selection
- **GIVEN** at least one row is selected
- **WHEN** the user assigns a named color category
- **THEN** the assigned rows use that color in all Crossplots and retain the category when selection is cleared

### Requirement: Adjustable chart height
The workspace SHALL allow vertical resizing with a pointer and keyboard and SHALL resize docked chart canvases to fill the usable width and height of their panels.

#### Scenario: Enlarge a docked chart
- **GIVEN** a visible chart in a docked workspace
- **WHEN** the user drags the bottom separator down or presses Arrow Down on it
- **THEN** the workspace and chart canvas grow vertically

### Requirement: Compact chart presentation
Docked charts SHALL display their titles in the tab. Curve Plot SHALL present the plot without a provenance table or explanatory paragraphs above it.

#### Scenario: Open a docked curve panel
- **GIVEN** a dataset with curve observations
- **WHEN** the user opens a docked curve panel
- **THEN** the plot is visible with one tab title and no curve data table

### Requirement: Single tab group
Workspace SHALL start with one crossplot where scalar data are available. The tab strip SHALL offer a plus menu for crossplots, histograms, curve plots, and tables. New tabs SHALL open in the same full-size group. A type that requires unavailable data SHALL be disabled.

#### Scenario: Add a histogram
- **GIVEN** a workspace displaying its default crossplot
- **WHEN** the user selects Histogram from the plus menu
- **THEN** the histogram occupies the same chart area and the crossplot remains available in its tab

### Requirement: Readable automatic axes
Automatic linear bounds SHALL stay nonnegative when all valid values are nonnegative. Automatic bounds SHALL round outward to readable endpoints on linear and logarithmic axes. Scientific tick labels SHALL display a base of ten with a superscript exponent.

#### Scenario: Plot positive permeability values
- **GIVEN** positive permeability values and a logarithmic axis
- **WHEN** the chart calculates automatic bounds and formats the ticks
- **THEN** the bounds contain the plotted values and small powers of ten are shown with superscript exponents

### Requirement: Interactive workspace tables
Each docked table SHALL support column sorting, explicit column filters, visibility and reordering independently of other tables and source data.

#### Scenario: Sort and filter
- **GIVEN** a multi-page table with numeric values in the source decimal convention
- **WHEN** the user filters and sorts a column
- **THEN** the table sorts the matching rows before pagination and reports the matching row count

#### Scenario: Change visible columns
- **GIVEN** a table with several source columns
- **WHEN** the user hides or moves a column
- **THEN** headers and cells follow the new view order while filters still refer to the original source fields
