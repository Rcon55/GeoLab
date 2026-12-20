# Proposal

## Why

Studio currently assembles experimental curves from database-shaped rows. Issue [#28](https://github.com/Rcon55/GeoLab/issues/28) needs a reusable Core contract that gives Studio and Research consistent scientific inputs and preserves the verified [Studio baseline](../../../../docs/development/refactoring-baseline.md).

## What Changes

- Define a typed Python contract for pressure and reported saturation observations, including segment, step and series identity, explicit units and provenance.
- Adapt one explicitly mapped local table and one released snapshot fixture to that contract. Expose deterministic ordered curves and structured diagnostics.
- Compare existing Studio curve behavior against the Core result on equivalent synthetic inputs. Preserve current routes and distinguish shape parity from stricter QC findings.
- Defer model fitting, sample-level scalar joins, a new file format, live fetching and changing Studio's production execution path.

## Capabilities

### New Capabilities

- `core-capillary-curves`: Source-independent normalization, curve assembly and diagnostics for capillary measurements.

### Modified Capabilities

None.

## Impact

Continues [#7](https://github.com/Rcon55/GeoLab/issues/7). Coordinate browser integration with [PR #26](https://github.com/Rcon55/GeoLab/pull/26) and its dependent [PR #27](https://github.com/Rcon55/GeoLab/pull/27). Core can be tested natively before either PR merges. This additive contract needs no data migration or new service. Revert its focused change to roll back.
