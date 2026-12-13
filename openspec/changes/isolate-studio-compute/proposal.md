# Proposal

## Why

Studio's hydrostatic calculator loads Pyodide and invokes Python directly in `main.tsx`. [Issue #5](https://github.com/Rcon55/GeoLab/issues/5) and the next Studio item in [issue #28](https://github.com/Rcon55/GeoLab/issues/28) call for a typed compute adapter and evidence of native parity and browser responsiveness.

## What Changes

- Move Pyodide initialization and the call to the matching native Core function behind a typed browser adapter. Keep the form, units, localized results and route in Capillary Lab.
- Verify successful calculations and rejected inputs against shared native and browser cases. Cover lazy runtime loading, warm reuse and retry after a failed first load.
- Measure cold load, warm calculation and main-thread responsiveness. Record the pinned Pyodide CDN dependency, test conditions and measurements for the later worker decision.
- Limit the first slice to the existing hydrostatic model and synthetic inputs. Worker migration, additional scientific packages and new compute features are outside this proposal.

## Capabilities

### New Capabilities

- `studio-hydrostatic-compute` — Typed local execution of the Core hydrostatic calculation and runtime recovery in Studio.

### Modified Capabilities

None.

## Impact

The change affects the Studio bootstrap, the Capillary Lab calculator, browser runtime tests and the native parity fixtures. It builds on the Capillary Lab route integrated in PR #32 and uses the existing Pyodide pin and Core API. The open workspace and capillary PRs are independent. Reverting returns the calculator to the previous inline adapter without a data migration.
