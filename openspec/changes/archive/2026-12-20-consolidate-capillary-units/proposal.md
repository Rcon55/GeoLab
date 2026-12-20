# Proposal

## Why

Core's capillary adapters keep a separate table of pressure and saturation conversion factors. Portable project IO already ships a versioned unit table used by both Python and TypeScript. Sharing the factors will let Core maintain the overlapping conversions in one place while keeping the capillary input contract and existing project files compatible.

## What Changes

- Expose a native Core operation for resolving the normalization factor of an explicitly declared capillary pressure or reported saturation unit.
- Move the existing versioned resource into Core's unit boundary and use it from the capillary adapters and both portable project IO consumers.
- Preserve existing accepted units, numerical results, diagnostics, and source provenance for both workflows. The scope covers conversion to Pa and saturation fraction. Chart display, Mesaverde ingestion, browser runtime changes and additional units are outside this slice.

## Capabilities

### New Capabilities

- `scientific-unit-normalization` owns the supported Core conversion contract for explicit capillary units and the versioned factors shared with portable projects.

### Modified Capabilities

None.

## Impact

Continues the unit-rules item in [#28](https://github.com/Rcon55/GeoLab/issues/28) and the capillary contract in [#7](https://github.com/Rcon55/GeoLab/issues/7). Builds on `define-core-capillary-contract` and `share-local-project-io`, both present on `main`. The scope can proceed independently of the runtime adapter in [#5](https://github.com/Rcon55/GeoLab/issues/5). No dependencies, data migrations or file-format changes are required. Revert the resource move and its caller changes together to restore the current implementations.
