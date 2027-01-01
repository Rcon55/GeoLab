# core-permeability Delta

## ADDED Requirements

### Requirement: Calculate the flow zone indicator

Core SHALL calculate RQI = √(k/φ), φz = φ/(1 − φ) and FZI = RQI/φz in SI units from permeability in m² and porosity as a fraction, and permeability back from FZI and porosity. Nonfinite and nonpositive inputs, and porosity of one or more, MUST be refused.

#### Scenario: Reference sample

- **GIVEN** a permeability of 100 mD and a porosity of 0.20
- **WHEN** Core calculates FZI
- **THEN** RQI is 0.702 µm and FZI is 2.81 µm
- **AND** the permeability calculated back is 100 mD

### Requirement: Calculate R35 by the Winland equation

Core SHALL calculate log R35 = 0.732 + 0.588 log k − 0.864 log φ with R35 in µm, k in mD and φ in percent, and permeability back from R35 and porosity. The result SHALL name the equation and the declared kind of permeability. Studio MUST warn when the permeability is not uncorrected air permeability, and MUST NOT convert it.

#### Scenario: Reference sample

- **GIVEN** an air permeability of 100 mD and a porosity of 20%
- **WHEN** Core calculates R35
- **THEN** it returns 6.08 µm

#### Scenario: Klinkenberg permeability

- **GIVEN** a permeability declared as corrected by Klinkenberg
- **WHEN** the page of the R35 model is open
- **THEN** it warns that the coefficients were found for uncorrected air permeability

### Requirement: Exclude unsuitable measurements with a reason

A measurement without positive permeability or without porosity between zero and one MUST be excluded with a reason and counted. Different values of one sample in one condition MUST NOT be averaged silently. When several test conditions are present and their column is chosen, the calculation MUST wait for the choice of one.

#### Scenario: Two confining pressures

- **GIVEN** a table where each sample was measured at 800 and 4300 psi
- **WHEN** the user chooses the column of conditions
- **THEN** the calculation waits until one condition is chosen

### Requirement: Divide samples into classes by declared limits

Core SHALL divide samples by one to seven ascending limits. A value equal to a limit SHALL belong to the upper class. Presets SHALL only fill the fields. Studio MUST NOT choose the number of classes for the user. A class with fewer than three samples SHALL be marked.

#### Scenario: A value on the limit

- **GIVEN** limits of 0.5 and 2 µm and a sample with R35 of 2 µm
- **WHEN** classes are assigned
- **THEN** the sample belongs to the third class

### Requirement: Report scatter without calling it prediction

For every class the result SHALL give the number of samples, the logarithmic mean and the standard deviation of log k around the line of the class, beside one straight line of log k against porosity on the same samples. The page MUST state that classes are made from the measured permeability and that the scatter is not an error for rock of unknown class. Lines MUST NOT leave the porosity range of their class.

#### Scenario: Compare with one line

- **GIVEN** samples of two rocks with different FZI
- **WHEN** the model is calculated with one limit between them
- **THEN** the scatter of both classes and of the single line are shown together with the statement
