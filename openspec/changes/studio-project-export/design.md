# Design

## Context

`App` owns the shared local and public source lists. `WorkspacePage` selects a source, and `DockWorkspace` currently copies the source into each panel's parameters. Most chart and table settings live in panel components. `TablePanel` stores draft filters and a computed result. Dockview currently uses one tab group, with drag and floating groups disabled.

## Goals / Non-Goals

Restore the panel settings and layout supported by the shipped workspace and keep the UI responsive for disk-backed local data. Preserve the existing analysis semantics. Undo history, zoom and hover state, unsubmitted filter drafts and broader Explorer selections are outside the file contract.

## Decisions

- **File contract.** A `.geolab.duckdb` file is a single checkpointed DuckDB database. A Studio header table carries the format identifier `geolab-studio-project` and schema version `1`. Studio tables hold source metadata and the workspace document, which may use JSON for bounded settings. Separate data tables preserve local source cell strings, column order, decimal convention, explicit unit mappings and stable source-scoped row IDs. Persist an explicit row order because query results have no implicit order. Distinguish empty cells and zero throughout query conversion. A public source stores only `datasetId` and `version`. Pin the engine and record the database storage compatibility level alongside the independent Studio schema version. The database gives Studio a single portable artifact and transactional local state.
- **Browser storage and file transfer.** Run DuckDB-Wasm in a worker with an OPFS-backed database. Stream the selected file into an isolated OPFS candidate and open it in read-only mode for validation before enabling edits. Checkpoint and close or otherwise freeze a consistent export snapshot before streaming its bytes to a user-chosen destination. Use a writable file stream on supported browsers. Whole-file buffers and generated in-memory Blobs are unsuitable for this path. Begin verification in desktop Chromium and document the tested environment. Where storage, space or streaming export is unavailable, show an actionable error and preserve the current project. Keep partial staging files isolated and clean them up on failure or cancellation. Provision space for the candidate and any query scratch files.
- **Workspace ownership and queries.** Keep typed panel settings in Studio state, keyed by panel ID. Pass only the panel ID through Dockview. Tables request bounded pages, histograms request aggregates, and crossplots request bounded point results. Reuse chart controls and preserve the semantics of the current filters and unit conversions when executing queries. Use stable source-scoped row IDs for linked selection. The UI indicates any limit applied to the displayed points. Keep row highlighting and query caches ephemeral. Leave scientific models in Core.
- **Layout contract.** Version the Studio projection of the supported layout: ordered tab IDs, the active panel ID and the workspace height override. Reconstruct the Dockview group with its public API. An empty panel list restores an empty workspace. Allocate subsequent panel IDs without reusing any restored ID. Studio's projection limits the file's coupling to Dockview internals and lets the importer reject unknown or dangling references before touching the active view.
- **Public resolution.** After an explicit public load action, query the configured public catalog by exact ID and version, obtaining metadata even when the release falls outside its default listing page. Load the snapshot using the existing anonymous public reader. Project text supplies no endpoint, fetch options or credentials. Keep the resolved source in the candidate until restore succeeds.
- **Restore transaction.** Validate the header and schema version first, then the expected base tables and bounded metadata. Use Studio-owned queries and disable automatic extension loading and external access during project validation and analysis. Validate unique IDs, source references, panel compatibility, column references, settings, units and layout. Keep the old workspace and shared source lists active until the candidate finishes initializing. Present file and restore status through localized accessible controls and return focus to the workspace on success.

## Risks / Trade-offs

- Wasm memory and OPFS quota are browser-dependent. Measure end-to-end behavior on a generated project whose checkpointed file is at least 3 GiB. Record open and export time, time to first page, representative filter and chart query timings, peak memory and disk usage. Evaluate OPFS-backed spill for operations that need scratch space. Record any workload that exceeds the tested limits and return a recoverable failure in Studio.
- A portable file may carry private measurements and source names. Identify the embedded table at export and keep file operations on-device.
- Public availability can change after export. Report the exact missing or unreachable version and offer retry for a temporary read failure.
- Workspace initialization can fail after parse succeeds. Preserve the active workspace until the candidate layout finishes restoring.

## Migration Plan

Version 1 is the first portable format. Existing sessions continue to open using their current defaults. Future Studio schema migrations run on a staged copy and preserve the input file. Roll back by reverting the Studio change. Exported files remain usable with a compatible Studio schema and DuckDB storage version.
