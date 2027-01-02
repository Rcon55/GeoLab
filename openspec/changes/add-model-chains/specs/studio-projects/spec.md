# studio-projects Delta

## ADDED Requirements

### Requirement: Keep chains of models in the project

A project file SHALL keep chains with their models, common input and names. A file whose chain refers to a missing model or puts one model into two chains MUST be refused. Projects without chains SHALL open as before.

#### Scenario: Open a saved chain

- **GIVEN** a project with a calculated chain and its depth plot
- **WHEN** it is opened in a clean browser without a network
- **THEN** the chain, its models, results and the plot are the same
