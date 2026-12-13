# Portable Studio projects

In Workspace, choose **Create project from dataset** to start a project from the selected Studio dataset. Local data can come from a CSV, TSV or XLSX imported through the existing Import workflow. **Open project** opens an existing `.geolab.duckdb` file. A project that references public data asks to load its pinned release before replacing the current workspace.

Use **Analytical field mappings** to declare which source fields and units to analyze. A numeric mapping stores converted values and a validity status. For a measurement table, explicitly map the experiment, series, method, branch, acquisition step, conditions and replicate columns to enable a Curve Plot. The plot controls specify the series and methods on both axes and the replicate pairing policy. A condition-set identifier is scoped to its experiment. The **Match explicit replicate IDs** policy requires matching identifiers and excludes groups with more than one candidate on either axis.

**Export project** writes a checkpointed file through a browser file picker. The exported file contains the local input data as well as the analysis settings. Keep the export in a location appropriate for those data. Working copies and query results stay on-device.

## Version 1 database

Studio v1 pins DuckDB-Wasm `1.33.1-dev129.0` with DuckDB engine `v2.0.1`. This prerelease supports updating a file staged in OPFS. DuckDB-Wasm `1.32.0` could read the staged file but failed to commit changes to it in Chromium. New projects start from a small, empty database created with DuckDB's `v1.4.0` storage compatibility option. Studio's schema version identifies application metadata and is independent of the DuckDB file version. The tested reader and writer is the pinned Wasm engine.

| Table | Contents |
| --- | --- |
| `studio_project` | One row with the format marker, schema version, source metadata, and the versioned workspace document. The workspace document holds ordered panels, their settings, the active panel and the height. |
| `studio_rows` | Original source strings in column order keyed by stable source-scoped ordinal. The source metadata holds the decimal convention and reported units, when provided by the source. A user-declared unit for a field is stored separately in its mapping. |
| `studio_values` | Mapped analytical values keyed by source ordinal and field index. The field mapping records the quantity, declared input unit, analysis unit and conversion policy. A status distinguishes a valid value from missing or invalid input. Unmapped fields have no analytical values. |
| `studio_observations` | Explicit observation identities and context linked by source ordinal. Curve points are ordered by acquisition step within branch. |

A public project stores the exact catalog dataset ID and release version and its workspace settings. The resolved public data use a separate local working copy. That copy is outside the export.

## Browser and local storage

The desktop Chromium workflow needs a secure origin, OPFS and the writable file picker for export. Studio stages an opened project in OPFS and uses a dedicated DuckDB worker. Opening needs local space for the entire staged file in addition to the original. Export needs space for the output at its chosen destination. The browser can apply an origin quota that is lower than available disk space. The source file is left intact if staging, validation or analysis initialization fails.

Transfers are bounded to 8 MiB chunks. Tables fetch 50 rows at a time, histograms request aggregate counts and charts cap displayed points at 5,000. DuckDB has a 512 MiB managed memory target and an OPFS scratch directory. Query memory also depends on the cardinality of intermediate joins, aggregations and sorts. The browser test measures the wider Chromium process usage separately.

## Reproduce the large-project browser check

Generate the synthetic database outside the repository with Python and `duckdb==1.4.4`, then point Playwright at that file. The fixture uses deterministic synthetic notes with compression disabled for the generated bulk rows to exercise a checkpointed file of at least 3 GiB.

```sh
python apps/web/e2e/generate_project_fixture.py /tmp/geolab-large.geolab.duckdb --large
npm --prefix apps/web run build
GEOLAB_LARGE_PROJECT_FIXTURE=/tmp/geolab-large.geolab.duckdb \
  npm --prefix apps/web run test:browser -- projects.spec.mjs
```

The test sends the export stream to a real writable OPFS handle selected by a test shim. It then opens the exported file from disk in a separate Chromium profile. The browser picker supplied by the host OS is outside this automated check.

## Verification for issue #30

The Chromium `159.0.8154.6` run used Linux on an AMD Ryzen 9 7940HS with 60 GiB of RAM. The synthetic database and its export each measured 4,324,864,000 bytes (4.03 GiB). It had 5,500,015 source rows. The first session rendered a histogram of 5,500,007 valid pressure observations, one experimental curve with points in acquisition order and a crossplot across experiments. The crossplot returned the four expected measurement pairs using two selected methods and explicit replicate matching. The incompatible-condition and duplicate matches were absent. The results matched after reopening the exported file in a fresh profile.

| Operation | Observed elapsed time |
| --- | --- |
| Open and validate with a table as the active panel | 9.40 s |
| Apply the pressure filter | 0.85 s |
| Render the histogram | 0.83 s |
| Open one curve | 0.11 s |
| Render the crossplot across experiments | 4.39 s |
| Checkpoint and export | 8.99 s |
| Reopen with the crossplot as the active panel | 13.42 s |

The largest observed transfer chunk was 8 MiB. The peak sampled Chromium process-tree RSS was 1.69 GiB. The peak sampled OPFS usage was 8.06 GiB, including the staged database and the test export destination. These figures describe the tested fixture and environment.

The locked frontend install, unit suite (39 tests), production build, Studio browser suite (18 tests), database browser suite (7 tests), and strict OpenSpec validation passed locally. The checks covered pinned public releases, a malformed database, an unsupported schema version, a broken layout, failure of the first restored query, local quota failure, cancellation, and retry after exhausting the DuckDB query memory limit. The Python suite passed all 20 tests and Ruff passed.
