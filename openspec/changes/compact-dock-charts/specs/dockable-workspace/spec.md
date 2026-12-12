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
