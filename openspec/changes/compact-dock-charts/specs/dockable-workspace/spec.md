## ADDED Requirements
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
