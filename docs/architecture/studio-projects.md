# Portable Studio projects

**Save project** in the object panel writes everything in the tree to one `.geolab.duckdb` file: local tables with corrections, well logs, pinned releases, relations, subsets, categories, charts, own sets and screens with their arrangement. The line above the tree shows the project name and **Not saved** after a change. Looking at another object is not a change.

- The next save writes to the same file when the browser allows it. If another program changed the file, Studio asks first. **Save as…** and **New project** are in the menu next to the project name.
- A file opened through the file input has no write access, so its first save asks for a location.
- **Open** reads and checks the whole file first. A damaged file, a newer version or a cancelled operation leaves the open work as it was. Studio asks before it replaces unsaved work.
- A project with published datasets names them and downloads nothing until **Load and open**. **Open without them** keeps their charts in the project and marks the datasets **Not loaded**.
- A borehole image is not copied to the project. Studio asks for its file again.

## Unsaved work

Studio copies unsaved work to private browser storage two seconds after a change. If the tab closes or fails, the next visit offers **Restore** and **Delete** with the time of the copy. Work that is open in another tab is not offered. The copy is deleted after saving, **New project** or **Delete**, and after 14 days without an answer.

- The copy contains the local data of the project. It never leaves the device, but anyone who uses the same browser profile can restore it. On a shared computer, save or delete the work before you leave.
- The browser can clear its storage. Only a saved file is a lasting copy.
- When the storage is unavailable or full, Studio says that restoring is off and keeps working.
- The copy covers the objects in the tree. Edits in the previous window of a version 1 file are not copied.

## Version 1 files

A version 1 file opens on a screen: one dataset, a tab for each panel in the same order, with the same axes, units, bins and table range. The original file is not changed, and the first save asks for a new one. The file opens in its previous window, which names the reason, when it has something that screens cannot show in the same way:

- more than 50,000 rows or 32 Mi characters
- a mapping of experiments and series
- a unit of a field without a quantity
- a histogram with limits of values, or a table range that cannot be applied
- for a published release, any panel except a crossplot of two measurement groups

The rest of this section and the limits of large files below describe the previous window. A project that references public data asks to load its pinned release before replacing the current workspace. **Save project** there writes version 1 again, and **Close project** is in the menu of the project in the tree. The rest of this section and the limits of large files below describe that window.

Use **Analytical field mappings** to declare which source fields and units to analyze. A numeric mapping stores converted values and a validity status. For a measurement table, explicitly map the experiment, series, method, branch, acquisition step, conditions and replicate columns to enable a Curve Plot. The plot controls specify the series and methods on both axes and the replicate pairing policy. A condition-set identifier is scoped to its experiment. The **Match explicit replicate IDs** policy requires matching identifiers and excludes groups with more than one candidate on either axis.

A crossplot of a pinned public release pairs measurements by sample. Each point needs exactly one measurement in each of two groups that share property, method, protocol and conditions. Studio starts with porosity and the permeability group that has the most samples in common, and lists the other groups. Repeats are excluded with a reason and never averaged. Choose **Within one experiment step** to pair by experiment, series and method instead.

**Save project** writes a checkpointed file through a browser file picker. Browsers without a save dialog, including Safari, download the file instead. The exported file contains the local input data as well as the analysis settings. Keep the export in a location appropriate for those data. Working copies and query results stay on-device.

## Version 1 database

The [shared Core contract](project-io.md) defines the data tables and the native API that Research uses. Studio's workspace payload holds ordered panels, their settings, the active panel and the height. Studio pins DuckDB-Wasm `1.33.1-dev129.0` for updating a file staged in OPFS.

A public project stores the exact catalog dataset ID and release version and its workspace settings. The resolved public data use a separate local working copy. That copy is outside the export.

## Browser and local storage

The desktop Chromium and Safari workflows need a secure origin and OPFS. Private windows can refuse OPFS. Without a save dialog, export first writes a separate copy in OPFS, starts a regular download from it and removes the copy after an hour or on a later visit. This needs origin quota for both the working copy and the download copy. Before version 26 Safari lacks `createWritable`, so a worker writes local files through a synchronous access handle. Studio stages an opened project in OPFS and uses a dedicated DuckDB worker. Opening needs local space for the entire staged file in addition to the original. Export needs space for the output at its chosen destination. The browser can apply an origin quota that is lower than available disk space. The source file is left intact if staging, validation or analysis initialization fails.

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
