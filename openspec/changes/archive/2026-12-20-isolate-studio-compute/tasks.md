# Tasks

## 1. Compute adapter

- [x] 1.1 Extract lazy initialization of the pinned Pyodide runtime into the Studio browser compute module. Test no eager load, one initialization for concurrent requests, reuse after success, and retry after module-fetch and initialization failures.
- [x] 1.2 Expose the typed hydrostatic operation using the bundled native Core source. Run one synthetic fixture through pytest and real Chromium. Check reference values in Pa, zero, rejected negative and nonfinite inputs, overflow, and concurrent calls with distinct inputs.

## 2. Capillary Lab integration

- [x] 2.1 Move form state and result formatting into the calculator component on `/capillary`. Verify loading and error announcements, retry without reload, localized labels, Pa and kPa output, route navigation and preserved curve controls in Chromium.
- [x] 2.2 Verify that numerical arguments and results remain local. Observe requests before, during and after synthetic calculations and assert that the runtime request path carries no calculation data and warm calls need no runtime download.

## 3. Verification and measurement

- [x] 3.1 Run the locked Studio build, unit and browser suites, and the native hydrostatic tests. Verify the default and alternate desktop themes and report the actual results.
- [x] 3.2 Measure first output and initialization in fresh contexts and execution on warm calls. Measure main-thread responsiveness during the same workload. Document commands, browser, hardware, cache and network conditions, results and implications for workers.
