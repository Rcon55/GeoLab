# Proposal

## Why

Studio keeps imported tables and workspace edits in the current browser session. [Issue #30](https://github.com/Rcon55/GeoLab/issues/30) calls for a portable file that restores the same analysis in a fresh session.

## What Changes

- Add Open Project and Export Project actions to `/workspace` for an analysis backed by one local table or one pinned public release. Verify the first round trip with a synthetic local table.
- Define a Studio-owned versioned document that preserves source references, panel settings, applied filters, units and layout. Include the local table in its own payload. Public sources reference the exact catalog release and resolve through the existing public read flow.
- Validate the file and resolve its source before replacing the workspace. Report unsupported versions, missing releases and restore failures while preserving the current session.
- Defer autosave, shared storage, multiple sources per project, and project files for Explorer or Capillary Lab. Preserve existing routes.

## Capabilities

### New Capabilities

- `studio-projects` — Local project export, fresh-session reopen and restore failure handling.

### Modified Capabilities

None.

## Impact

The change affects Studio workspace state, panel settings, dataset registration and public release resolution. It extends the workspace baseline tracked in [PR #21](https://github.com/Rcon55/GeoLab/pull/21) and coordinates with [issue #15](https://github.com/Rcon55/GeoLab/issues/15). It uses the workspace and catalog behavior present on `main` and can proceed independently of PRs #21, #26 and #27. It requires no new service, database migration or Core capillary contract. A revert removes the file actions and restores the prior session-only workflow. Exported files stay on the user's device and require a Studio version that supports their format.
