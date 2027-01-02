# studio-projects Delta

## ADDED Requirements

### Requirement: Keep the joint log model in the project

A project file SHALL keep the settings and the complete result of a joint log model. An opened project SHALL show its charts without Python. Damaged settings or results MUST be refused as an error of the file.

#### Scenario: Open without network

- **GIVEN** a saved project with a calculated joint model
- **WHEN** it is opened without network
- **THEN** the page, the depth plots and the table show the saved result
