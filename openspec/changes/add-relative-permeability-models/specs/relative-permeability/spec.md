# relative-permeability Delta

## ADDED Requirements

### Requirement: Calculate Corey and LET curves

Core SHALL calculate the relative permeability of two phases by Corey and by LET from the normalized saturation, the end points and the shape parameters of each phase. Residual saturations whose sum is 1 or more MUST be rejected. Values outside the residual saturations MUST NOT be clipped.

#### Scenario: Corey curve

- **GIVEN** residual saturations 0.2 and 0.2, end point 0.5 and exponent 2 for water
- **WHEN** relative permeability is calculated at water saturation 0.5
- **THEN** the normalized saturation is 0.5 and water relative permeability is 0.125

#### Scenario: LET curve

- **GIVEN** the same saturations and end point with L = 2, E = 1 and T = 2
- **WHEN** relative permeability is calculated at water saturation 0.5
- **THEN** water relative permeability is 0.25

### Requirement: Fit each experiment separately

Core SHALL fit the shape parameters for each sample, experiment, branch and phase with fixed end points, and SHALL return the number of points and the error in logarithmic and linear form. Corey MUST have at least three points between the end points and LET at least five. A parameter that stops at a search limit SHALL be marked.

#### Scenario: Two branches

- **GIVEN** a sample with drainage and imbibition points
- **WHEN** the model is calculated
- **THEN** each branch has its own parameters

#### Scenario: Too few points for LET

- **GIVEN** an experiment with four points between the end points
- **WHEN** LET is fitted
- **THEN** no parameters are returned and the reason is named

### Requirement: Keep measurements as they are

Every excluded point SHALL have a reason. A zero MUST NOT be replaced by a small number. Values above 1 SHALL be used and counted. A change in the wrong direction SHALL be reported without removing points. The sum of two relative permeabilities MUST NOT be required to equal 1.

#### Scenario: Zero at the end point

- **GIVEN** a curve whose last point is zero
- **WHEN** it is fitted
- **THEN** the point is left out of the fit and is reported as zero

### Requirement: Check a common curve on a held-out sample

Core SHALL fit one set of shape parameters to a group of experiments with equal weight of each experiment. The check MUST leave out all experiments of a sample together and SHALL state that the end points of that sample were known.

#### Scenario: Sample with two branches

- **GIVEN** four samples with both branches
- **WHEN** the check leaves out one sample
- **THEN** neither of its branches takes part in the fit
