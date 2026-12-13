# Tasks

## 1. Disk-backed project storage

- [ ] 1.1 Pin DuckDB-Wasm and document the Studio v1 schema and DuckDB storage compatibility level. Verify worker initialization and checkpoint persistence in OPFS. Add schema tests for local strings, empty cells, zeros, decimal and unit metadata, stable IDs, invalid references and future versions.
- [ ] 1.2 Implement bounded file staging and checkpointed export to a writable stream. Verify fresh-session reopen, a canceled transfer and a simulated quota error, including cleanup and preservation of the active project. Document supported browsers and local disk requirements.
- [ ] 1.3 Generate a synthetic project database whose checkpointed file is at least 3 GiB. Verify bounded open and export transfers in desktop Chromium before integrating the panels. Record peak memory and temporary disk usage. Keep the generated file out of Git.

## 2. Workspace state and data access

- [ ] 2.1 Move live source data out of Dockview parameters and store panel settings and applied filters by panel ID. Test independent panel settings, tab order, active tab, workspace height, empty layouts and allocation of a distinct ID after restore.
- [ ] 2.2 Add bounded page, crossplot and aggregate queries for local project tables. Test filter and unit parity with the existing local workflow, stable linked selection, an explicit point limit and recoverable query-resource failures. Verify that no panel loads the full table.

## 3. Export and reopen in Studio

- [ ] 3.1 Add localized project actions to `/workspace`, stage restores until successful and document the workflow. Verify a synthetic fresh-session round trip, no project-operation network requests, exclusion of authentication and selection state, and preservation of the old workspace for malformed files or failed view initialization.
- [ ] 3.2 Resolve exact public releases only after the explicit load action. Use browser mocks for a pinned older release, a missing or withdrawn release and a transient failure. Assert anonymous public lookup parameters and preserve the current workspace on failure.

## 4. Integration verification

- [ ] 4.1 Run the 3 GiB or larger fixture through open, first page, filtering, charts, export and fresh-session reopen in desktop Chromium. Record timings, peak memory, temporary disk usage, browser version and hardware. Verify matching results and measure transferred chunk sizes. State the verified limits in the PR.
- [ ] 4.2 Run the locked Studio install, unit tests, build and configured browser suites. Verify existing routes, desktop layouts, themes, navigation, resize and linked selection using synthetic or mocked data. Record the actual results in the PR.
