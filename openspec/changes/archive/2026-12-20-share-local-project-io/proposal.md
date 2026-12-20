# Proposal

## Why

The implementation of [issue #30](https://github.com/Rcon55/GeoLab/issues/30) puts project IO and file validation in Studio. Other GeoLab products need a supported way to open and export the same files. Python DuckDB 1.4.4 already read a synthetic Studio v1 export and checkpointed a copy that Studio reopened in Chromium. The shared interface is the missing part.

## What Changes

- Establish a Core-owned contract for portable project data and provide a native Python reader and writer usable by Research and other callers.
- Use the same contract for the browser's DuckDB-Wasm adapter. Keep browser file handles and OPFS in the browser adapter, and keep Studio workspace settings in Studio.
- Add a local Research example and automated exchange in both directions. Cover existing v1 files, original and typed data, units, stable identities and pinned public release references.
- Keep shared hosting, publication, remote storage and automatic release retrieval outside this change.

## Capabilities

### New Capabilities

- `local-project-io` — Shared read and export of portable project data across GeoLab products.

### Modified Capabilities

None.

## Impact

This extends `studio-project-export` and supports the component boundaries in [issue #28](https://github.com/Rcon55/GeoLab/issues/28). It depends on the implementation of #30 in the current branch. The existing DuckDB container and v1 files remain readable. The change adds a native DuckDB dependency for callers using project IO and documents the engine versions verified in both directions. A revert restores the Studio ownership of its adapter. Studio must still be able to open compatible files produced before the revert. No database service or migration is required.
