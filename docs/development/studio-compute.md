# Studio hydrostatic compute

Studio's Capillary Lab calls the typed browser adapter in `apps/web/src/adapters/compute`. The adapter binds the bundled Core function to a page-local Pyodide runtime. It accepts height in m and water-minus-hydrocarbon density contrast in kg/m³ and returns pressure in Pa or an error category. The calculator owns form state, localized messages and formatting in Pa and kPa.

On first use, the adapter downloads Pyodide `0.27.7` assets from jsDelivr. Chromium verified that the external requests were asset GETs without request bodies and that warm calculations sent no further external requests. Synthetic failures of the entry module, the Emscripten module and the runtime lockfile each recovered after a second submission in the same page. On retry, a fresh entry URL bypasses a cached import rejection. [Pinned Pyodide API](https://pyodide.org/en/0.27.7/usage/api/js-api.html)

Native pytest and Chromium use the same 11 [synthetic reference cases](../../tests/fixtures/hydrostatic_cases.json). Successful results must agree within the larger of `1e-9 Pa` absolute and `1e-12` relative tolerance. Negative and nonfinite inputs, and finite inputs whose product overflows, must raise the corresponding Core validation error.

## Reproduce the checks

```sh
uv run pytest tests/test_hydrostatic.py
npm --prefix apps/web ci
npm --prefix apps/web run build
npm --prefix apps/web run test:browser -- --grep hydrostatic
GEOLAB_MEASURE_COMPUTE=1 npm --prefix apps/web run test:browser -- --config playwright.compute.config.mjs
```

The compute configuration uses Vite development mode to call the typed adapter directly from the test. The production preview tests exercise the actual Capillary Lab UI. The optional measurement uses the live CDN without network throttling, headless Chromium `159.0.8154.6` on Linux, an AMD Ryzen 9 7940HS, and a fresh browser context with the HTTP cache disabled for each cold sample. UI first output and adapter initialization are measured in separate contexts. The UI sample ends when its output is written to the DOM. Each initialization sample is followed by 25 warm calls in the same context.

The production build and Ruff checks passed. Verification covered 45 frontend unit tests, 27 native Python tests, 22 production Studio browser tests, eight database browser tests and two compute browser tests (parity and measurement). Production coverage included both desktop themes and the 4.03 GiB project round-trip.

## Observed timings

| Measurement | Range across three samples |
| --- | --- |
| First UI output after submission | 1.98–2.00 s |
| Adapter initialization | 2.04–2.11 s |
| Longest cold main-thread task | 815–833 ms |
| Largest gap in the 16 ms cold heartbeat | 826–846 ms |
| Warm calculation p95 per context | 0.1–0.2 ms |
| Largest gap in the 16 ms warm heartbeat | 16.4–16.5 ms |

Cold initialization interrupted UI work for roughly 0.8 s in each run. The warm sample registered zero Long Tasks. The worker decision should focus on isolating cold initialization and measuring representative heavier workloads with the same typed adapter contract.
