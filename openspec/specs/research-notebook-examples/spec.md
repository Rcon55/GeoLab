# research-notebook-examples Specification

## Purpose

Provide reproducible local examples of scientific workflows that call the native GeoLab Core.

## Requirements

### Requirement: Reproducible hydrostatic notebook

Research SHALL provide a notebook that evaluates hydrostatic capillary pressure with the native Core API. The example SHALL identify synthetic inputs, units, pressure sign, assumptions, Python and Core versions, and its expected result. A documented locked environment SHALL replay the notebook locally without credentials or external data.

#### Scenario: Replay the reference case from a fresh environment

- **GIVEN** the checked-out Core and the locked notebook environment
- **WHEN** a user executes the notebook locally with a synthetic height of 10 m and density contrast of 200 kg/m³
- **THEN** the notebook verifies 19,613.3 Pa to an absolute tolerance of 0.000001 Pa and reports the environment and model versions

#### Scenario: Verify pressure at the free-water level

- **GIVEN** a synthetic nonnegative density contrast and zero height above the free-water level
- **WHEN** the notebook calls Core
- **THEN** capillary pressure is zero Pa
