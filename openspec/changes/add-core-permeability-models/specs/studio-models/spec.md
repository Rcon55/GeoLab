# studio-models Delta

## ADDED Requirements

### Requirement: Offer permeability models for core

The catalog SHALL offer permeability by FZI and permeability by R35 as separate models in a core group. Each SHALL take porosity and permeability with confirmed quantities and units from a table or a published release. A calculation MUST NOT start until the limits are confirmed.

#### Scenario: Create an FZI model

- **GIVEN** a table with declared porosity and permeability
- **WHEN** the user creates the model, takes the preset limits and confirms them
- **THEN** every sample gets its FZI and class, and the page shows the scatter of each class

### Requirement: Create charts from a permeability model

Buttons of the model SHALL create a crossplot of permeability against porosity with the line of each class, a histogram with the limits, a comparison of calculated and measured permeability and a table. The FZI model SHALL also create RQI against φz. Scales, units and lines SHALL be ready. Points SHALL share selection with the source table.

#### Scenario: Permeability against porosity

- **GIVEN** a calculated FZI model with three classes
- **WHEN** the user presses the button of this chart
- **THEN** permeability has a logarithmic scale and three lines are drawn
- **AND** a point selected on the chart is selected in the source table

### Requirement: Make subsets from classes

On request Studio SHALL create one subset of the source table for each class that has samples. Subsets SHALL stay as they are when limits change, and the page SHALL offer to create them again. The creation MUST be reversible.

#### Scenario: Change a limit afterwards

- **GIVEN** subsets made from three classes
- **WHEN** the user moves a limit
- **THEN** the subsets keep their rows and the page says that they no longer match the classes

### Requirement: Calculate a permeability curve

The classes of a permeability model SHALL feed separate models that calculate permeability along an interval of one open log file from a porosity model or curve and one class named by the user. Depths whose porosity is outside the range of the class SHALL be marked and counted. The curve MUST be labeled as calculated and MUST NOT appear among source data. When the limits of the chosen class move, the calculation MUST wait until the user chooses the class again.

#### Scenario: One class in an interval

- **GIVEN** a calculated FZI model and a porosity model of an open file
- **WHEN** the user names an interval and a class
- **THEN** the depth plot shows the calculated permeability on a logarithmic scale
- **AND** a change of the porosity model recalculates it
