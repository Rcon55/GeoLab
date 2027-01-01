# studio-models Delta

## ADDED Requirements

### Requirement: Create a model from the catalog

Studio SHALL open a catalog page from the add button of the «Models» section. The page SHALL list available models in groups by the kind of measurement they use, and for each model name what it calculates and what data it needs. It MUST NOT list models that do not exist yet. The page SHALL have its own address and work from the keyboard.

#### Scenario: Create a J-function

- **GIVEN** a session with a table
- **WHEN** the user presses the add button and creates the J-function in the capillary group
- **THEN** the page of a new model opens in the work area
- **AND** the model appears in the «Models» section of the tree

#### Scenario: No data

- **GIVEN** a session without data
- **WHEN** the user creates the J-function
- **THEN** the import page opens and names the quantities that the model needs

### Requirement: List created models in the tree

The «Models» section SHALL list only models that the user has created. A model without a complete calculation SHALL be marked as not calculated. The mark MUST be available to assistive technology. An empty section SHALL keep its add button.

#### Scenario: Close the tab of an unfinished model

- **GIVEN** a new model with entered parameters and no result
- **WHEN** the user closes its tab
- **THEN** the model stays in the tree with the mark, and opens with the same parameters

#### Scenario: Complete the calculation

- **GIVEN** a model marked as not calculated
- **WHEN** its first calculation is complete
- **THEN** the mark disappears
