# Tasks

## 1. File contract and workspace state

- [ ] 1.1 Implement the Studio v1 codec and document the supported format, byte limit and source payloads. Add codec tests for local strings, decimal and unit metadata, public references, empty layouts, invalid references, oversized files and future versions.
- [ ] 1.2 Move live source data out of Dockview parameters. Store panel settings and applied filter definitions by panel ID. Verify independent chart settings, sorted and filtered table behavior, and linked selection with the existing Studio browser tests.
- [ ] 1.3 Capture and reconstruct tab order, active tab and workspace height. Test that zero tabs stay empty, restored IDs resolve correctly and adding a panel after restore allocates a distinct ID.

## 2. Export and reopen

- [ ] 2.1 Add localized project file actions to `/workspace` and document the user workflow and embedded data. Use the synthetic local data fixture in a fresh-context browser round trip. Verify units, empty and zero cells, applied filter results, panel settings and layout. Verify zero project-action requests and inspect an export made with mocked auth and a highlighted row for excluded state.
- [ ] 2.2 Add exact public release resolution with the explicit load action and the existing public snapshot loader. Use browser mocks for a pinned older release, a missing or withdrawn release and a transient failure. Assert request parameters, anonymous access and the absence of fallback to the latest version.
- [ ] 2.3 Commit staged workspace and source state only after successful restore. Verify via browser tests that malformed files, unsupported versions, broken layout references and failed view initialization preserve the prior workspace and sources. Verify retry or choosing another file after a failure.

## 3. Integration verification

- [ ] 3.1 Run the locked Studio install, unit tests, build and configured browser suites. Verify existing routes, representative desktop layouts, light and dark themes, navigation, resize and linked selection using synthetic or mocked data. Record the actual results in the PR.
