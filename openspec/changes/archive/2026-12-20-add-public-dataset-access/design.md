## Decisions
Use explicit versioned snapshot pages sourced from the existing scientific projections. Grant read access only to snapshots referenced by the published catalog. Neither private schema privileges nor admin views are changed. The catalog can immediately withdraw the snapshot from anonymous reads.

Use the application-level browser-session registry for public and local sources. The public loader checks page size, enumeration, release identity, and row count before adding a dataset. Keep native records for the existing scientific pairing logic and curve plot. Concurrent catalog and data failures remain retryable.

## Rollback
Remove the catalog entry to withdraw anonymous database access. The existing ZIP endpoint is independent. The previous application build can ignore the new API.
