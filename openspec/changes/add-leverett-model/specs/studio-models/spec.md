# studio-models Delta

## ADDED Requirements

### Requirement: Work with a model on its page

Studio SHALL open a model as a tab of the work area with its data, conditions, forms and result. Settings MUST belong to the model, not to a shared panel. Several models of one kind SHALL be independent. Studio SHALL run the calculation outside the interface thread and let the user cancel it.

#### Scenario: Two models of one kind

- **GIVEN** two J-function models with different subsets
- **WHEN** the user changes the lower saturation limit of the first one
- **THEN** the result of the second model does not change

#### Scenario: Conditions are not confirmed

- **GIVEN** a model with data and a preset of conditions that the user has not confirmed
- **WHEN** the page is shown
- **THEN** the calculation is not started and the page names the missing step

### Requirement: Take data from tables and releases

The J-function model SHALL accept one table with sample, porosity, permeability, pressure and saturation columns, two tables with a confirmed relation, or a published release with chosen measurement groups. Units and the saturation phase MUST be declared. Studio SHALL show how many samples and steps are used and why others are excluded.

#### Scenario: One table

- **GIVEN** an imported table with declared units for porosity, permeability, pressure and saturation
- **WHEN** the user creates a J-function model and chooses the sample column
- **THEN** the page shows the used samples and steps and the excluded ones with reasons

### Requirement: Create charts from a model

Every chart button SHALL create an ordinary chart beside the page with axes, units, scales, points and model lines already set. The chart SHALL be in the tree, follow the model and keep the changes the user makes to it. Points MUST lead to their source records. Calculated values MUST be labeled as calculated.

#### Scenario: Chart of J and saturation

- **GIVEN** a calculated model with two forms
- **WHEN** the user presses the button of the J chart
- **THEN** a chart opens on the right with points of all used samples, both lines and a logarithmic J axis
- **AND** selecting a point selects its row in the source table

#### Scenario: Change a parameter

- **GIVEN** a chart created from the model with a changed marker size
- **WHEN** the user changes the lower saturation limit
- **THEN** the lines are updated and the marker size stays

### Requirement: Keep the set of a model separate

A model SHALL have its own set of subsets and categories. Checkboxes in the tree SHALL show and change it while its tab is active. A change on another screen MUST NOT change the model.

#### Scenario: A subset on another screen

- **GIVEN** a model that uses the subset «Sandstone»
- **WHEN** the user turns this subset off on another screen
- **THEN** the model keeps using it

### Requirement: Mark an outdated result

Studio SHALL mark the result as outdated when its data, corrections, conditions or set change, and SHALL replace it only after a complete calculation. A failed or cancelled calculation MUST leave the previous result with its mark.

#### Scenario: Correct a source value

- **GIVEN** a calculated model
- **WHEN** the user corrects the permeability of one sample in the source table
- **THEN** the result is marked as outdated until it is calculated again

### Requirement: Explain the method and its parameters

Every kind of model SHALL provide its theory in a dialog: applicability, equations with symbols and units, a worked example, limits and references. Every adjustable parameter SHALL have short help with its meaning, unit, usual range and effect. Both MUST be translated and available by pointer, touch and keyboard. A usual range MUST NOT limit the input.

#### Scenario: Help for a parameter

- **GIVEN** the page of a J-function model in Russian
- **WHEN** the user moves the focus to the help button of the contact angle and presses Enter
- **THEN** a short Russian text explains the angle, its unit, the usual range and the effect on J
- **AND** Escape closes it and returns the focus

#### Scenario: Read the theory during work

- **GIVEN** a model with changed parameters
- **WHEN** the user opens and closes the theory
- **THEN** the dialog shows the equations of all four forms with an example, and the parameters stay as they were
