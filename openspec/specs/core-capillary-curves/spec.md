# core-capillary-curves Specification

## Purpose

Define a shared Core contract for assembling and inspecting capillary observations from local tables and released datasets.

## Requirements

### Requirement: Explicit normalization and provenance

Core SHALL accept explicitly mapped local observations and validated release observations through adapters to a shared scientific contract. It SHALL retain original values, units, source locators where available, and explicit pressure and saturation semantics. Supported normalized values SHALL use Pa and saturation fraction. Core MUST report unsupported units and MUST preserve unknown semantics without inventing a phase, basis or pressure convention.

#### Scenario: Equivalent local and release observations

- **GIVEN** a local synthetic table with pressure in kPa and saturation in percent and an equivalent released fixture in Pa and fractions
- **WHEN** each is mapped with explicit metadata and assembled independently
- **THEN** their normalized values and step order agree and each retains its own source identity and original units

#### Scenario: Missing unit and reported saturation

- **GIVEN** a local pressure column without a declared unit and a reported MICP saturation with unknown phase
- **WHEN** the adapters validate the inputs
- **THEN** the pressure mapping fails with a diagnostic and the reported saturation remains phase unknown

### Requirement: Isolated deterministic curve assembly

Core SHALL assemble selected pressure and saturation series only within the same dataset version, sample, experiment, branch, cycle and replicate. It SHALL pair by step identity with matching acquisition index, enforce compatible effective conditions, and return curves in deterministic order with at least two eligible pairs. It MUST retain gaps and expose their reasons without interpolation, averaging or treating missing values as zero.

#### Scenario: Complementary observations belong to different releases

- **GIVEN** pressure and saturation share an experiment and step label but have different release versions
- **WHEN** Core assembles the segments
- **THEN** those observations do not pair and each missing axis is reported in its own segment

#### Scenario: Mixed eligibility in acquisition order

- **GIVEN** a segment with two compatible pairs, a missing axis value, conflicting step conditions and a rejected observation
- **WHEN** Core assembles the observations in shuffled input order
- **THEN** the two compatible pairs are retained in acquisition order and the other steps are reported as gaps with distinct reasons

### Requirement: Separate compatibility and scientific diagnostics

Core SHALL return structured diagnostics with observation identity and available source locations. It SHALL distinguish source quality flags, missing or ambiguous pairing, invalid values, unsupported units and saturation outside zero to one. It MUST preserve source measurements and make compatibility results distinct from stricter scientific QC.

#### Scenario: Keep zero and report an out-of-range measurement

- **GIVEN** a valid zero pressure and a finite reported saturation above one in an otherwise compatible segment
- **WHEN** a caller requests the compatibility result and diagnostics
- **THEN** zero is preserved as a value, the saturation is reported as outside range, and neither measurement is changed
