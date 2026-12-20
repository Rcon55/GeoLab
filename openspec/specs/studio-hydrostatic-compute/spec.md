# studio-hydrostatic-compute Specification

## Purpose

Studio invokes the native Core hydrostatic model locally through a typed browser compute interface.

## Requirements

### Requirement: Hydrostatic parity

The adapter SHALL evaluate the bundled Core hydrostatic function in the browser. Inputs SHALL be height above free-water level in metres and water-minus-hydrocarbon density contrast in kg/m³. It SHALL return pressure in Pa and reject negative, nonfinite and overflowing cases consistently with native Core.

#### Scenario: Evaluate a synthetic reference

- **GIVEN** a height of 10 m and a density contrast of 200 kg/m³
- **WHEN** Studio invokes the hydrostatic adapter
- **THEN** it returns 19,613.3 Pa within the shared fixture tolerance

#### Scenario: Reject an overflowing result

- **GIVEN** finite inputs whose hydrostatic product overflows
- **WHEN** the adapter evaluates them
- **THEN** it reports an invalid calculation and the calculator displays no pressure

### Requirement: Local runtime lifecycle

Studio SHALL load its pinned runtime on first use, share initialization among concurrent calls and reuse successful initialization. A failed load SHALL surface a retryable error. Inputs and results MUST stay on-device.

#### Scenario: Retry a failed runtime load

- **GIVEN** the first runtime asset request fails and a later attempt can reach the CDN
- **WHEN** the user retries the calculation
- **THEN** the calculator returns the reference result without a page reload or sending numerical inputs over the network

#### Scenario: Reuse the initialized runtime

- **GIVEN** one successful calculation in the current page
- **WHEN** the user calculates with different valid inputs
- **THEN** the adapter returns the corresponding result using the initialized runtime

### Requirement: Capillary Lab calculator

The hydrostatic calculator SHALL remain accessible from Capillary Lab with localized input labels, Pa and kPa output, and visible loading and error states.

#### Scenario: Use the calculator alongside curves

- **GIVEN** the user is viewing Capillary Lab
- **WHEN** the user expands the hydrostatic calculator and submits a valid case
- **THEN** the calculator displays the formatted pressure and the experimental curve controls remain available
