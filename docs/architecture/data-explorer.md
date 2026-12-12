# Local Data Explorer — first slice

Local UTF-8 CSV/TSV with explicit separator and decimal convention. Limit 5 MiB, 50,000 data rows, 200 columns, one million cells. Blank physical lines skipped; ragged records, invalid quotes and duplicate/blank headers rejected. Empty strings count as missing; no automatic unit inference or interpretation of text sentinels. Preview first 20 rows, full numeric count/min/mean/max and crossplot of finite paired values; optional positive-only log axes; initial SVG implementation has been superseded by the ECharts adapter, which renders all valid pairs within current file limits.

Numeric subset preparation: explicitly map columns to allow-listed quantities, explicitly choose source units (no preselected unit), convert to SI/fraction, validate range, preserve missing values and optionally replace sample labels with per-export sequential IDs. The resulting local CSV contains no source names or text labels, but exact values and grouping may identify a source. Not a full anonymization, not a complete canonical dataset, not permission to redistribute. No upload or persistent storage. No real files stored; the demo is synthetic.

Follow-up: XLSX (sheet selection, no formula execution), histogram/quantiles, full experiment metadata and provenance, larger files/workers, review disclosure and rights. Before enabling contributions, implement separate consent, rights review and staging per data-contributions.md. Browser UI smoke testing and dependency locking remain foundation tasks.

Browser regression coverage: Chromium checks local file import, statistics, positive-only crossplot, explicit units, reviewed CSV download, blocked outbound requests during Data Explorer use, and actual Pyodide execution. Run npm --prefix apps/web run build, install Chromium with Playwright, then npm --prefix apps/web run test:browser. The Python smoke test depends on the pinned public Pyodide CDN; do not infer a production network guarantee from a local CI run.

Second slice: XLSX via read-excel-file 9.3.25, local sheet and header row selection, no formula evaluation (cached values may be stale), numeric cells normalized to decimal dot. Bounds checked after workbook parsing; compressed input cap 5 MiB does not guarantee safe decompressed size, use trusted files only. Histograms use equal-width bins, type-7 quantiles (P05/P25/P50/P75/P95). Workbook browser fixture coverage pending.

Third slice: ECharts charts with zoom, PNG export, axis options and local brush. No linked selection or performance benchmarks yet.
