# Proposal

## Why

Research needs a reproducible example that calls native Python Core from a notebook. This is P2 of [issue #28](https://github.com/Rcon55/GeoLab/issues/28) and the first deliverable of [issue #29](https://github.com/Rcon55/GeoLab/issues/29).

## What Changes

- Add one locally executable notebook using a documented synthetic hydrostatic reference case.
- Give the example an isolated, locked execution environment and a documented clean run.
- Defer public release access, publication, hosting and Studio integration.

## Capabilities

### New Capabilities

- `research-notebook-examples`: Reproducible local scientific notebooks that call Core.

### Modified Capabilities

None.

## Impact

Adds a notebook and an execution environment under `research/`. Depends on the existing hydrostatic Core API. The Core package and Studio require no changes. Reverting the notebook and environment removes the example without a data migration.
