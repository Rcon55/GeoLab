# studio-models Delta

## ADDED Requirements

### Requirement: Create connected log models as one chain

The catalog SHALL offer a chain that creates shale volume, porosity and water saturation models connected to each other. The models SHALL stay separate pages and stand inside the chain in the tree. Parameters that need confirmation MUST NOT be confirmed for the user.

#### Scenario: Create a chain

- **GIVEN** an open LAS file with one declared curve each of gamma ray, density and resistivity
- **WHEN** the user creates the log interpretation chain
- **THEN** three connected models appear inside it with these curves chosen
- **AND** each step names what it still needs

#### Scenario: Same numbers as separate models

- **GIVEN** a chain and three separate models with the same input and parameters
- **WHEN** both are calculated
- **THEN** all curves are equal

### Requirement: Set the common input once

The file, the source of values and the interval of a chain SHALL be set on its page and read by all its models. A page of a model in a chain SHALL show them without editing and lead to the chain. A change MUST mark the affected results as outdated and calculate them in order.

#### Scenario: Change the interval

- **GIVEN** a calculated chain
- **WHEN** the user changes its interval and confirms the values of every step on the page of the chain
- **THEN** shale volume, porosity and saturation are calculated for the new interval

#### Scenario: Work without shale

- **GIVEN** a chain with the Simandoux equation
- **WHEN** the user turns the shale volume step off
- **THEN** porosity is calculated without the correction
- **AND** saturation asks for another source of shale volume or for Archie and MUST NOT change the equation silently

### Requirement: Show where depths are lost

The page of a chain SHALL show how many depths of the interval have a value after each step and the reasons of the rest.

#### Scenario: Porosity is not positive

- **GIVEN** a chain where porosity is not positive at 12 depths
- **WHEN** it is calculated
- **THEN** the porosity step reports 12 depths with this reason and saturation has no value there

### Requirement: Copy a chain as a variant

A copy of a chain SHALL have its own models connected to each other and the same parameters. Changing the copy MUST NOT change the original. Two chains of one file SHALL be comparable on one depth plot with the name of the chain at each curve.

#### Scenario: Another equation in the copy

- **GIVEN** a calculated chain and its copy
- **WHEN** the user changes the shale relation in the copy
- **THEN** only the models of the copy are calculated again

### Requirement: Apply a chain to another well

Studio SHALL create a chain for another open LAS file from an existing one. Methods and constants SHALL be taken over. Curves SHALL be chosen again by quantity. Gamma ray lines, water resistivity and shale parameters SHALL be offered as initial numbers without confirmation. The calculation MUST NOT start before the user confirms them.

#### Scenario: Second well

- **GIVEN** a calculated chain of one well and another file with the same quantities
- **WHEN** the user applies the chain to the second file
- **THEN** a new chain lists what has to be checked and has no result
- **AND** the first chain does not change

### Requirement: Make a chain of existing models and take it apart

Studio SHALL join connected models of one file into a chain and take a chain apart into separate models. A difference in the interval or the source of values MUST be shown and resolved by the user. Deleting a chain SHALL name the dependent charts and models and allow undo.

#### Scenario: Different intervals

- **GIVEN** connected models with different intervals
- **WHEN** the user joins them into a chain
- **THEN** the page names the difference and asks whose interval to take

#### Scenario: Take apart

- **GIVEN** a calculated chain
- **WHEN** the user takes it apart
- **THEN** three separate models keep the interval, parameters, connections and results
