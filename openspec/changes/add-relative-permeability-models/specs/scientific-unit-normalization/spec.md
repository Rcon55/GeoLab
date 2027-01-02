# scientific-unit-normalization Delta

## ADDED Requirements

### Requirement: Recognize relative permeability as a quantity

The unit contract SHALL include relative permeability with the units fraction and percent. Values above 1 SHALL be accepted. The unit MUST be confirmed by the user and MUST NOT be inferred from the values.

#### Scenario: Import percent

- **GIVEN** a column of relative permeability with the confirmed unit percent
- **WHEN** the value 45 is imported
- **THEN** the normalized value is 0.45 and the source value is kept
