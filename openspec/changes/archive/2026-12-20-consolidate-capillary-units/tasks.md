# Tasks

## 1. Shared Core factors

- [x] 1.1 Move the pinned v1 unit resource into the Core units package. Update native and browser project IO imports and document the resource location. Verify the resource contents are identical and that the version 1 mapping tests cover original unit metadata and bar, psi and percent conversions.
- [x] 1.2 Add and document the native capillary factor operation. Update both capillary adapters. Test all six accepted unit codes, missing and incompatible units, existing diagnostics, signed pressure, zero, and preservation of saturation phase and source metadata.

## 2. Integration verification

- [x] 2.1 Run Python tests and Ruff. Build a wheel and import the unit resolver from an independent installed environment to verify the resource ships with Core and works without the project IO extra.
- [x] 2.2 Run the Studio unit tests, production build and focused portable project browser round trips using synthetic data. Verify the existing Core/Studio curve parity fixture and the version 1 exchange in both directions. Record results and run strict OpenSpec validation.

## Verification results

- Python 3.11.15 passed all 37 tests and Ruff. A wheel installed into a separate environment without DuckDB resolved capillary units and normalized a synthetic observation.
- Studio passed all 43 unit tests, including the shared Core curve fixture, and built with Vite. Two Chromium project scenarios passed with DuckDB 1.4.4 on the native side. Studio rebuilt the bar, psi, and percent mappings before exporting. Core verified the original units, conversion identifier, and typed values, then Studio reopened the native copy.
- Strict OpenSpec validation passed for this change.
