# Design

## Context

The prototype bundles `hydrostatic.py` as source, loads Pyodide `0.27.7` from jsDelivr after form submission, and maps returned Pa to the UI in `main.tsx`. After PR #32 the calculator sits in an expandable section of `/capillary` alongside the experimental curve workflow. On `03d71f9`, all nine native hydrostatic cases passed. One Chromium production-build smoke run returned 19.6133 and 196.133 kPa and reported 2,703 ms from the initial click to visible output. The smoke run does not provide separate runtime load, warm call or responsiveness measurements.

## Goals / Non-Goals

Keep the calculator usable through the existing route and expose its execution as an interface independent of React, the browser database adapter and workspace state. Retain the same model and browser execution architecture while collecting evidence for the threading decision.

## Decisions

- **Adapter contract.** Add a Studio browser compute module with an asynchronous hydrostatic operation. The input has numeric `heightM` and `densityContrastKgM3`. The success result exposes `pressurePa`. Use a stable distinction between invalid input and runtime failure. Invoke the bundled Core function with fixed Python code and pass numerical arguments without constructing code from input. Keep validation of the model domain and overflow in Core. Test concurrent calls with separate arguments.
- **Runtime lifecycle.** Keep the pinned CDN and cache a single successful initialization per page. Collapse concurrent initializations. Clear failed initialization state and verify that a repeat attempt can recover from both an initial module fetch failure and an initialization failure. Keep runtime acquisition lazy. Allow a controlled loader in lifecycle tests and use the real pinned runtime for parity.
- **Studio integration.** Give the existing calculator a focused component. Keep its disclosure, navigation and input state behavior. The component owns form parsing, busy state, output formatting in kPa and Pa, and localized errors. Keep the curve workflow and public dataset handling on their existing path.
- **Parity.** Use one repository fixture from native pytest and a real Chromium adapter test. Cover the current positive and zero reference values, negative and nonfinite inputs, and finite inputs that overflow. Store nonfinite literals as explicit fixture tokens and decode them in each runner. Compare output in Pa with a stated tolerance and check the native rejection category.
- **Measurement.** Record multiple fresh-context runs with browser cache disabled and warm calls in the same pages. Capture time to first output, adapter initialization and warm execution. Measure main-thread responsiveness with a heartbeat or long-task observations around initialization and calculation. Document the sample count, browser, hardware, network and cache conditions. Use those measurements to assess workers for future workloads.

## Risks / Trade-offs

- CDN availability affects the first calculation. Exercise the visible error and retry flow with synthetic failures, and record the external runtime dependency.
- A short calculator benchmark may miss costs from future scientific models. Report the workload and observed distributions before drawing conclusions about other compute paths.

## Migration Plan

Move the calculator and runtime behind the adapter on the existing route. Preserve the existing settings and navigation behavior. A revert restores the prior inline implementation without migrating data or changing the Core API.
