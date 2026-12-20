# Design

## Context

`curveModel.ts` groups database-shaped rows, checks candidate pairs and creates gaps before plotting. PR #26 reuses that path for public datasets. PR #27 adds a separate TypeScript audit that reports source locations, quality issues and applicability-aware monotonicity. The Python package has hydrostatic calculation and source-specific ingestion.

## Goals / Non-Goals

Ship a native, dependency-light Python interface and an end-to-end synthetic comparison. Preserve the distinction between a pair that the existing UI can display and an observation that passes stricter QC. Browser execution, feature routes, authoritative QC replacement and fitting are outside this change.

## Decisions

- Core owns immutable observation and result types. An observation carries a dataset namespace and version, sample, experiment, series, branch, cycle, replicate, acquisition step ID and index, quantity, canonical and original value/unit, condition reference, quality and available source locator. Pressure convention and phase and saturation phase/basis remain explicit or unknown. Relative file or release locators are enough for fixtures.
- Use two narrow input adapters. The local adapter consumes tabular rows with an explicit mapping and source namespace. The release adapter consumes already-loaded normalized rows. Both operate on supplied data in memory and call the same Core assembly function. Keeping database rows as Core inputs would perpetuate the storage coupling.
- Normalize pressure to Pa and saturation to fraction using an explicit supported unit map. Keep original values and signed pressure convention. Unknown condition IDs on both observations allow display with unknown condition status, matching Studio. Distinct conditions or one missing condition prevent pairing. Unknown phase and basis do not authorize a physical interpretation.
- Group by segment identity, pair distinct selected series by step ID, and verify their acquisition index. Keep ineligible steps with stable reasons. Return ordered curves and structured diagnostics as separate outputs. A curve needs two eligible pairs before presentation filters. Numeric values outside scientific validity are reported separately from legacy display eligibility.
- Keep display conversion, axis swap and log gaps in Studio. Compare a shared synthetic fixture at the assembly boundary. PR #27 remains the reference for its UI reports and conditional monotonicity until a later change verifies diagnostic parity and switches callers.

## Risks / Trade-offs

- Local columns can lack metadata. Require explicit identity and unit mapping and preserve unknown metadata. Verify that invalid mappings fail without partial inference.
- A native contract and the Studio implementation will temporarily coexist. A parity fixture protects the shared behavior. Record divergences before any caller switch.

## Migration Plan

Add the Core interface without modifying data or browser callers. Compare results on synthetic inputs. Revert the implementation to roll back. Move browser callers only through a subsequent reviewed change.
