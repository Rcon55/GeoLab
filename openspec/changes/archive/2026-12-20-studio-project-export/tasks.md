# Tasks

## 1. Disk-backed project storage

- [x] 1.1 Pin DuckDB-Wasm and document the Studio v1 schema and DuckDB storage compatibility level. Verify worker initialization and checkpoint persistence in OPFS. Add schema tests for preservation of original values and reported units, decimal metadata, stable IDs, invalid references and future versions.
- [x] 1.2 Implement bounded file staging and checkpointed export to a writable stream. Verify fresh-session reopen, a canceled transfer and a simulated quota error, including cleanup and preservation of the active project. Document supported browsers and local disk requirements.
- [x] 1.3 Generate a one-source synthetic project whose checkpointed database is at least 3 GiB. Include many experiments, multiple methods and replicates, and known expected curve points and crossplot pairs, including ambiguous and incompatible cases. Verify bounded open and export transfers in desktop Chromium before integrating the panels. Record peak memory and temporary disk usage. Keep the generated file out of Git.

## 2. Workspace state and data access

- [x] 2.1 Move live source data out of Dockview parameters and store panel settings and applied filters by panel ID. Test independent panel settings, tab order, active tab, workspace height, empty layouts and allocation of a distinct ID after restore.
- [x] 2.2 Persist typed analytical fields from explicit mappings. Test decimal parsing, unit conversion, unresolved units, distinct zero, missing and invalid states, and preservation of source values and reported units on remap and reopen.
- [x] 2.3 Add bounded page, curve, crossplot and aggregate queries over typed fields. Test filter parity, stable linked selection, acquisition order within curve branches, explicit method and replicate pairing, exclusion of ambiguous or incompatible observations, point limits and recoverable query-resource failures. Verify that no panel loads the full table.

## 3. Export and reopen in Studio

- [x] 3.1 Add localized project actions to `/workspace`, stage restores until successful and document the workflow. Verify a synthetic fresh-session round trip, no project-operation network requests, exclusion of authentication and selection state, and preservation of the old workspace for malformed files or failed view initialization.
- [x] 3.2 Resolve exact public releases only after the explicit load action. Use browser mocks for a pinned older release, a missing or withdrawn release and a transient failure. Assert anonymous public lookup parameters and preserve the current workspace on failure.

## 4. Integration verification

- [x] 4.1 Run the 3 GiB or larger fixture through open, first page, filtering, histogram, opening one curve, crossplot with multiple methods and replicates, export and fresh-session reopen in desktop Chromium. Check curve IDs and branch order and compare crossplot pairs against expected measurement IDs before and after reopen. Record timings, peak memory, temporary disk usage, transferred chunk sizes, browser version and hardware.
- [x] 4.2 Run the locked Studio install, unit tests, build and configured browser suites. Verify existing routes, desktop layouts, themes, navigation, resize and linked selection using synthetic or mocked data.

## Workflow follow-up

- Link the [local verification evidence](../../../../docs/architecture/studio-projects.md#verification-for-issue-30) from the PR after publication is approved.
