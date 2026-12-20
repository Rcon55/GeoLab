# Proposal

## Why

Studio keeps imported tables and workspace edits in the current browser session. [Issue #30](https://github.com/Rcon55/GeoLab/issues/30) calls for a portable file that restores the same analysis in a fresh session. Local projects can reach several GiB, so the workflow needs bounded memory across open, analysis and export.

## What Changes

- Add Open Project and Export Project actions to `/workspace` for an analysis backed by one local table or one pinned public release. Verify the first round trip with a synthetic local table.
- Store a project as one checkpointed DuckDB database file (`.geolab.duckdb`). Version the Studio schema inside the database, store measurements and workspace metadata in separate tables, and resolve public sources by exact catalog release through the existing public read flow.
- Preserve original values and reported units. Store typed analytical fields alongside them using explicit field and unit mappings, with traceability to the source values.
- Run DuckDB-Wasm in a Web Worker with disk-backed working storage in the browser's Origin Private File System (OPFS). Stream file transfers and query bounded panel results. Verify the complete workflow on a generated database of at least 3 GiB, including opening one experimental curve and building a crossplot from data with multiple methods and replicates.
- Validate the file and resolve its source before replacing the workspace. Report unsupported versions, missing releases and restore failures while preserving the current session.
- Defer autosave, shared storage, multiple sources per project, and project files for Explorer or Capillary Lab. Preserve existing routes.

## Capabilities

### New Capabilities

- `studio-projects` — Local project export, fresh-session reopen and restore failure handling.

### Modified Capabilities

None.

## Impact

The change affects Studio workspace state, panel data access, dataset registration and public release resolution. It adds a pinned DuckDB-Wasm dependency and browser file storage. It extends the workspace baseline tracked in [PR #21](https://github.com/Rcon55/GeoLab/pull/21) and coordinates with [issue #15](https://github.com/Rcon55/GeoLab/issues/15). It can proceed independently of PRs #21, #26 and #27 and requires no server changes or Core capillary contract. A revert removes the file actions and restores the prior session-only workflow. Exported files stay on the user's device and require a Studio version that supports their schema and storage format.
