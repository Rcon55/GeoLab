# Portable project IO

GeoLab Core owns the versioned `.geolab.duckdb` data contract. Research uses the native Python adapter. Studio uses the browser adapter in `apps/web/src/adapters/project`, which handles DuckDB-Wasm and OPFS independently of the interface. Studio owns the interpretation and restoration of its workspace payload.

## Version 1

The native and browser builds use the same [schema](../../src/geolab/project_io/v1.sql), [format metadata](../../src/geolab/project_io/v1.json) and [unit rules](../../src/geolab/project_io/units-v1.json). Existing Studio v1 exports retain their original format marker and table names.

| Table | Contents |
| --- | --- |
| `studio_project` | Format marker, schema version, one local or pinned public source, and the opaque Studio workspace payload. A native writer supplies a valid empty workspace. |
| `studio_rows` | Original source cells keyed by source-scoped ordinal. The source descriptor preserves column order, decimal convention and reported units. |
| `studio_values` | Typed values keyed by ordinal and field index. An explicit mapping records quantity, input and analysis units, and conversion version. Valid zero, missing data and invalid data have distinct representations. |
| `studio_observations` | Experiment, series, method, branch, acquisition step, conditions and replicate linked by source ordinal. |

Public references retain the exact dataset ID and release version. Core file operations keep data on-device. Studio can load the release using its existing explicit public-data action.

## Native API

Install `geolab-core[project-io]` for a native Python caller, or use the locked [Research environment](../../research/README.md).

```python
from geolab.project_io import open_project

with open_project("studio.geolab.duckdb") as project:
    print(project.source)
    first_batch = next(project.row_batches(size=50), [])
    project.export_copy("research-copy.geolab.duckdb")
```

`value_batches()` exposes the mapped values and conversion statuses. `observation_batches()` exposes measurement identity and acquisition context. Use `write_project(destination, source, rows, observations=...)` to create a portable project from a source descriptor and ordered row iterables. See the [Research notebook](../../research/notebooks/local-project-exchange.ipynb) for an executable example.

`export_copy` preserves the checkpointed input, including settings understood by other modules. Both writers stage on the destination filesystem and publish the completed file. The default rejects an existing destination. Pass `overwrite=True` to replace it atomically on success. A file with an uncheckpointed write-ahead log must be checkpointed by its owner before exchange.

## Engine compatibility

The native adapter pins DuckDB `1.4.4` and creates files with the `v1.4.0` storage compatibility option. Studio uses DuckDB-Wasm `1.33.1-dev129.0` (DuckDB engine `v2.0.1`). The Studio schema version and DuckDB storage version are separate. Changes to either writer's engine or storage level require repeating the exchange tests.

Rollback to the previous Studio implementation preserves the version 1 tables and workspace representation. The Studio build at `4512668` opened a file created by the native adapter in Chromium and read the expected source ordinal `11`.

## Verification

The exchange checks created a project with native Core, opened and edited the workspace in Studio, and reopened Studio's export after Research read and re-exported it. They verified original cells, unit mappings, typed values, stable row IDs, the selected panel and filter, and an exact public release reference.

The large run exercised Studio → Research → Studio on Linux with Chromium `159.0.8154.6`. The original and re-exported databases each measured 4,324,864,000 bytes (4.03 GiB). Native Core read batches of 50 raw rows, typed values and observations in 56 ms and exported a copy in 1.02 s, with 145 MiB peak Python RSS. Both file transfers used chunks up to 8 MiB. The final Studio session restored the filter, histogram, ordered experimental curve and four expected crossplot pairs across methods and replicates.

To reproduce the browser exchange, set `GEOLAB_PROJECT_PYTHON` to the locked Research interpreter when running the Studio browser suite. Also set `GEOLAB_LARGE_PROJECT_FIXTURE` to the synthetic file described in [the Studio fixture instructions](studio-projects.md#reproduce-the-large-project-browser-check) to include the large exchange.
