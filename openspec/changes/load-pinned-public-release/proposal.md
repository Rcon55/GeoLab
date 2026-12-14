# Proposal

## Why

Studio can load versioned public snapshots, and Core can assemble capillary curves from rows it already has. Research still needs a supported way to retrieve the exact version cited by a notebook and carry the release's provenance into local analysis.

## What Changes

- Add an explicit native Core reader for a published dataset ID and version, using the existing catalog and snapshot pages. Return release metadata and complete, validated sections for local analysis.
- Add a Research example that feeds the retrieved observations to Core's capillary assembler. Provide an offline replay with a synthetic snapshot and a documented opt-in run against the previously recorded public Mesaverde release.
- Keep project file open and notebook startup free of network requests. This slice covers read-only retrieval of one pinned release per call. Publication, private datasets, persistent caching, and changes to the Studio loader are outside scope.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `public-datasets` adds a native pinned-release reader and reproducible Research use of the retrieved observations.

## Impact

Continues the pinned public release item in [#28](https://github.com/Rcon55/GeoLab/issues/28) and the notebook follow-up in [#29](https://github.com/Rcon55/GeoLab/issues/29). Reuses the public projection and the capillary interfaces from [#7](https://github.com/Rcon55/GeoLab/issues/7). Requires the existing public catalog and page views for a live run. The protocol tests and offline notebook run use synthetic data. No database migration or storage change is required. Reverting removes the native reader and example.
