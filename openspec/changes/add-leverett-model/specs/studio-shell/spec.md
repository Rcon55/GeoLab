# studio-shell Delta

## ADDED Requirements

### Requirement: Manage models in the object tree

The «Models» section SHALL list every model of the session and offer to create one. A model SHALL be renamed, duplicated and deleted from its menu. Deleting a model SHALL state how many charts leave with it, and undo SHALL return the model and its charts.

#### Scenario: Delete and undo

- **GIVEN** a model with two charts on a screen
- **WHEN** the user deletes the model and chooses Undo
- **THEN** the model, both charts and their places are back

#### Scenario: No data yet

- **GIVEN** a session without data
- **WHEN** the user chooses the row that creates a J-function model
- **THEN** the import page opens and names the quantities that the model needs
