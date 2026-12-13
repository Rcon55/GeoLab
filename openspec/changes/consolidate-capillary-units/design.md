# Design

## Context

`petrophysics/capillary.py` embeds six factors. `project_io/contract.py` and `project_io/source.ts` already resolve mappings from the packaged `units-v1.json`. The project contract accepts a wider pressure vocabulary and aliases for unit labels. Curve Plot's display conventions also differ, including its psi constant of 6894.757293168 Pa per psi versus the v1 project's 6894.757 Pa per psi.

## Goals / Non-Goals

Put the shared numerical factors in an importable Core location with no dependency on project IO, DuckDB or Studio. Keep measurement and file-format validation at the existing adapter boundaries. Chart display and source-specific ingestion retain their existing conversion paths.

## Decisions

- Move the v1 JSON resource into a Core units package byte-for-byte. Load it as a packaged Python resource and update the existing TypeScript JSON import. Project IO continues to own the interpretation of project mappings and its format-specific errors. The versioned resource stays pinned for existing project compatibility.
- Expose a small Python operation that accepts an explicit capillary quantity and its reported unit and returns a factor. Map exact pressure codes to the v1 pressure factors. Map `1` and `%` to the corresponding fraction factors. The internal numeric lookup carries no phase, basis or pressure convention. Keep the capillary allowlist independent of v1 aliases and preserve the capillary adapter's existing `unsupported_unit` diagnostics and finite-value checks.
- Use the same resource on the native and browser builds. Parity tests will exercise the shared values and the different accepted vocabularies. The adapters retain control over original values, units, quantity labels and diagnostics.

## Risks / Trade-offs

Moving one file changes the resource path for two runtimes. Verify a wheel installed independently of the source tree and a Vite production build. The broader v1 vocabulary is useful for generic project mappings. A regression test must protect the narrower capillary input contract and the historically pinned v1 psi factor.

## Migration Plan

Update consumers and documentation together. Existing v1 files continue to use the same conversion identifier and schema. Roll back by reverting the resource move and both consumers in one change.
