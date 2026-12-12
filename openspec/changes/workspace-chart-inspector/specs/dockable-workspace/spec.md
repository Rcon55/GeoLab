## ADDED Requirements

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
