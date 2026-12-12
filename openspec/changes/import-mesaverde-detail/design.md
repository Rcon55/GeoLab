## Context
The index supplies the well API by numbered group. Individual test sheets carry sample metadata and one or six pressure tables.

## Decisions
Use an optional BIFF reader and validate documented table headers. Preserve raw readings, missing coordinates and pressure-unit disagreements. Use the detailed index to corroborate restored API zeros. Report identity and curve comparison as review evidence. Keep each workbook's series independently addressable by its checksum and locators. Hold ambiguous or incomplete identities for review.

## Rollback
Remove the optional reader and detail outputs. No migration or remote write is involved.
