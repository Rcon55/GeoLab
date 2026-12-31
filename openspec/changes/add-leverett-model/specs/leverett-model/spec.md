# leverett-model Delta

## ADDED Requirements

### Requirement: Calculate the Leverett J-function in SI units

Core SHALL calculate J = Pc √(k/φ) / (σ cos θ) from pressure in Pa, permeability in m², porosity as a fraction, interfacial tension in N/m and the contact angle through the wetting phase. The angle MUST be at least 0° and below 90°. Core SHALL provide the inverse conversion from J to pressure. Nonfinite and nonpositive inputs MUST be refused.

#### Scenario: Reference sample

- **GIVEN** k = 2·10⁻¹³ m², φ = 0.20, σ = 0.030 N/m, θ = 0° and pressures of 15, 30 and 60 kPa
- **WHEN** Core calculates J
- **THEN** it returns 0.5, 1 and 2

#### Scenario: Angle close to neutral wetting

- **GIVEN** a contact angle of 90°
- **WHEN** Core calculates J
- **THEN** it refuses the calculation and names the angle

### Requirement: Exclude unsuitable data with a reason

Core SHALL use steps with positive pressure and saturation from 0 to 1. It SHALL exclude a sample without one valid porosity and permeability or with fewer than two usable steps. Every exclusion MUST have a reason and be counted. Values MUST NOT be clipped or replaced. Drainage and imbibition MUST NOT be combined in one fit.

#### Scenario: Zero pressure and conflicting permeability

- **GIVEN** a sample with a step at zero pressure and a second sample with two different permeabilities
- **WHEN** the model prepares the data
- **THEN** the zero step is excluded with its reason and the other steps of that sample stay
- **AND** the second sample is excluded with its reason

### Requirement: Fit four forms of the common curve

Core SHALL offer a power law, a power law with an entry threshold, a smooth van Genuchten form and a piecewise curve through medians of samples. The three parametric forms SHALL minimize the saturation error at a given pressure with the same total weight of each sample. In the piecewise form every sample SHALL give one value to the median of a knot. The lower saturation limit SHALL be a declared number or be fitted between zero and the lowest observation.

#### Scenario: Recover known parameters

- **GIVEN** synthetic samples made from one curve with a known threshold and exponent
- **WHEN** the threshold form is fitted
- **THEN** the parameters match the known values within the declared tolerance

#### Scenario: A long curve does not dominate

- **GIVEN** one sample with 100 steps and one with 5 steps on different curves
- **WHEN** a form is fitted
- **THEN** both samples have the same total weight in the error

### Requirement: State the limits of a fit

Core SHALL mark a parameter that reaches its bound or is not determined by the data. Curves MUST NOT be extrapolated beyond the observed range of J.

#### Scenario: No plateau in the data

- **GIVEN** samples without steps below the entry threshold
- **WHEN** the threshold form is fitted
- **THEN** the threshold is marked as not determined by the data

### Requirement: Compare forms on the same steps

The report SHALL give MAE, RMSE and bias in saturation for every form on one common set of steps, with the number of samples and steps. Steps where a form is not defined MUST be excluded from the comparison for all forms and counted.

#### Scenario: A power law exceeds full saturation

- **GIVEN** steps with a small J where the power law gives a saturation above one
- **WHEN** four forms are compared
- **THEN** these steps are counted as outside the model and are not clipped
- **AND** all forms are compared on the remaining steps

### Requirement: Report prediction for a new sample separately

Core SHALL repeat the whole fit without one sample, or without one well when wells are known, and SHALL calculate the error of the left-out data. The error of the fit and the error of the prediction MUST have different names. The left-out data MUST NOT affect knots, limits or parameters.

#### Scenario: Leave one sample out

- **GIVEN** five samples
- **WHEN** the user checks the prediction
- **THEN** five fits are made, each without one sample
- **AND** changing the curve of a left-out sample does not change the parameters of its fit
