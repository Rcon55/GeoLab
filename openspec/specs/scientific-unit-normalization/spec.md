# scientific-unit-normalization Specification

## Purpose

Provide consistent normalization of explicitly declared capillary units for Core consumers and preserve the conversion rules used by portable project files.

## Requirements

### Requirement: Resolve explicit capillary normalization

Core SHALL expose a native operation that resolves the multiplicative factor from a declared pressure or reported saturation unit to Pa or fraction respectively. Pressure SHALL accept Pa, kPa, MPa and bar. Reported saturation SHALL accept 1 and %. Missing or unsupported units MUST fail without inference. A unit conversion alone MUST preserve the pressure sign and leave saturation phase and basis to the measurement metadata.

#### Scenario: Resolve equivalent declared values

- **GIVEN** a pressure of -2 kPa, a zero pressure in bar and a reported saturation of 25% with unknown phase
- **WHEN** a caller applies the resolved factors
- **THEN** the canonical values are -2000 Pa, 0 Pa and 0.25 fraction, and the saturation phase stays unknown

#### Scenario: An explicit capillary unit is required

- **GIVEN** a capillary pressure unit of psi, a reported saturation unit of percent spelled out, or an absent unit
- **WHEN** a caller requests the capillary normalization factor
- **THEN** Core reports an unsupported unit for each request

### Requirement: Preserve version 1 conversion compatibility

Native and browser readers and writers of portable projects SHALL preserve the accepted mappings and conversion factors of geolab-units-v1. For overlapping units, factors used in capillary normalization and v1 project mappings SHALL agree. The respective unit labels and accepted inputs MUST follow the caller's quantity contract.

#### Scenario: Project conversion retains its version and value

- **GIVEN** a compatible v1 project with pressure in bar and psi, saturation mapped from %, and explicit conversion metadata
- **WHEN** native and browser project IO read the original and write equivalent v1 data
- **THEN** the conversion identifier, original units, and typed numeric values agree with the existing v1 contract, including the psi factor of 6894.757 Pa per psi
