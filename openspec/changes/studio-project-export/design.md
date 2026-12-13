# Design

## Context

`App` owns the shared local and public source lists. `WorkspacePage` selects a source, and `DockWorkspace` currently copies the source into each panel's parameters. Most chart and table settings live in panel components. `TablePanel` stores draft filters and a computed result. Dockview currently uses one tab group, with drag and floating groups disabled.

## Goals / Non-Goals

Restore a project using the same analysis components and data operations as the live workspace. Project files cover panel settings and the layout supported by the shipped workspace. Undo history, zoom and hover state, unsubmitted filter drafts and broader Explorer selections are outside the file contract.

## Decisions

- **File contract.** Use a UTF-8 `.geolab-project.json` file with `format`, `version`, `source`, `panels` and `layout` fields. Use `format: "geolab-studio-project"` and `version: 1`. A local source reference names an entry in a separate `localTables` section with its `TableSource` headers, string rows, decimal and unit mappings. Omit derived caches and rebuild them through existing helpers. Scope the runtime source ID to the restored project so an existing session table with a matching name or ID stays distinct. Keep local row order and column positions stable within the embedded immutable snapshot. A public source reference carries `datasetId` and `version` without snapshot rows.
- **Workspace ownership.** Keep serializable panel definitions and typed settings in Studio workspace state, keyed by panel ID. Provide source data and settings via the workspace host, and pass only the panel ID through Dockview. Reuse existing chart controls, filter predicates and unit handling. Persist applied filter definitions and recompute matching rows on restore. Keep row highlighting ephemeral. Preserve the existing scientific table and chart behavior for the live workspace and other consumers of shared components.
- **Layout contract.** Version the Studio projection of the supported layout: ordered tab IDs, the active panel ID and the workspace height override. Reconstruct the Dockview group with its public API. An empty panel list restores an empty workspace. Allocate subsequent panel IDs without reusing any restored ID. Studio's projection limits the file's coupling to Dockview internals and lets the importer reject unknown or dangling references before touching the active view.
- **Local and public resolution.** Use the browser file picker for input and a Blob download for export. After an explicit public load action, query the configured public catalog by exact ID and version, obtaining metadata from that catalog even if the release falls outside its default listing page. Load the snapshot with the existing public loader and anonymous credentials. Project text supplies no endpoint, fetch options or credentials. Keep the resolved source in the candidate project until restore succeeds.
- **Restore transaction.** Parse to an unknown value and validate the version before validating the rest of the document. Check supported fields, unique IDs, panel compatibility, column references, settings, units and layout. Stage the candidate workspace and its Dockview initialization before publishing it to the active workspace and shared session. Keep the old instance available until commit. Dispose failed or stale candidates and revoke download object URLs. Present file and restore status through localized accessible controls and return focus to the workspace on success.

## Risks / Trade-offs

- Local payloads increase file size and memory use. Enforce the existing table limits and a documented project-file byte limit at read and export. Test that every file produced within those limits can reopen with the same values.
- A portable file may carry private measurements and source names. Identify the embedded table at export and keep file operations on-device.
- Public availability can change after export. Report the exact missing or unreachable version and offer retry for a temporary read failure.
- Workspace initialization can fail after parse succeeds. Preserve the active workspace until the candidate layout finishes restoring.

## Migration Plan

Version 1 is the first portable format. Existing sessions continue to open using their current defaults. Treat future format migrations as explicit parser changes. Roll back by reverting the Studio change. Existing project files remain usable with a version of Studio that supports format 1.
