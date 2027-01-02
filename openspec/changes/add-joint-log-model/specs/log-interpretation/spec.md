# log-interpretation Delta

## ADDED Requirements

### Requirement: Solve volumes from several logs together

Core SHALL find volumes of rock, shale and effective porosity at every depth that minimise the weighted squared difference between measured and calculated logs. Each log SHALL be weighted by its stated uncertainty. Every volume MUST be between zero and one and their sum MUST be one. Only the chosen logs SHALL take part.

#### Scenario: Known volumes come back

- **GIVEN** gamma ray, density and neutron logs calculated from known volumes without noise
- **WHEN** the model is calculated with the same properties
- **THEN** it returns these volumes and a misfit of zero

#### Scenario: Solution on the boundary

- **GIVEN** a depth where the best unconstrained solution has negative shale volume
- **WHEN** it is calculated
- **THEN** shale volume is zero, the other volumes are the best ones under this condition
- **AND** the depth is counted as standing on the boundary

#### Scenario: Components cannot be told apart

- **GIVEN** properties of rock and shale that are equal for all chosen logs
- **WHEN** the calculation is requested
- **THEN** it is refused and the components are named

### Requirement: Find saturation with the volumes

Core SHALL calculate water saturation from resistivity by the Simandoux equation with the volumes of the same depth. By default saturation above one SHALL stay as calculated with a mark and MUST NOT change the volumes. The user MAY require saturation not above one; Core SHALL then include resistivity with its uncertainty in the common solution and report how many depths the condition changed.

#### Scenario: Default

- **GIVEN** a depth where the equation gives saturation 1.2
- **WHEN** the model is calculated with the default settings
- **THEN** the result is 1.2 with a mark and porosity is the same as without resistivity

#### Scenario: The limit is on

- **GIVEN** the same depth and the limit turned on
- **WHEN** the model is calculated
- **THEN** saturation is not above one, porosity is solved again and the depth is counted

### Requirement: Report quality of the joint solution

The result SHALL contain the calculated value of every chosen log, the misfit per spare log, and uncertainties of shale volume and porosity that follow from the uncertainties of the logs. With no spare log the misfit MUST be reported as not available. A depth without a reading of any chosen log SHALL have no result and a reason.

#### Scenario: No spare log

- **GIVEN** two chosen logs and two independent volumes
- **WHEN** the model is calculated
- **THEN** volumes are returned and the misfit is reported as not available

#### Scenario: A reading is missing

- **GIVEN** three chosen logs and a depth without neutron
- **WHEN** the model is calculated
- **THEN** this depth has no values and is counted as having no neutron reading
