# Design

## Context

`apps/web/src/project/schema.sql`, `contract.ts` and `database.ts` define the current v1 schema, validation and IO. The same database embeds portable data and a Studio workspace document. The browser uses DuckDB-Wasm with OPFS. Research runs Core through native Python and currently has no project IO API.

## Goals / Non-Goals

Support local exchange with one format and one data contract. Research can run from a local notebook or script. Each module owns the interpretation of its settings. Public release retrieval, notebook state exchange and server publication are outside this slice.

## Decisions

- **Ownership.** Keep the versioned SQL schema and portable metadata definitions in Core, in a form usable by the Python package and browser build. Share fixtures for typed values, unit provenance, observation IDs, pinned releases and invalid metadata. Put native filesystem handling in the Python adapter. Expose browser DuckDB-Wasm and OPFS IO behind a reusable adapter without a dependency on React, Dockview or Studio state. Studio continues to own panel configuration and layout validation.
- **Compatibility.** Retain the existing v1 physical tables and format marker. Treat the legacy `workspace` field as an opaque Studio payload at the Core boundary. Preserve it on data-only re-export. A v1 compatibility adapter supplies the valid empty layout when creating a file outside Studio. Studio can then build a workspace from the data when desired. Reserve independently versioned module metadata for a future format revision.
- **Core API.** Provide a documented local reader with a context-managed lifetime and bounded record batches for raw rows, mapped analytical values and observation identity. Provide a writer that accepts a portable source descriptor and batches. Keep a public dataset ID and release version as a reference. Scientific conversions use the supported rules for the source mapping. Native IO can be installed as an optional dependency for Research and other callers.
- **IO behavior.** Use trusted application SQL, validate format version and base-table shape, and disable external access when opening a project. In native export, stage and checkpoint a temporary database on the destination filesystem and promote it on success. Preserve the original file and clean up staging on failure. Measure one multi-GiB exchange using file- or batch-based readers to verify that file bytes and input rows stay bounded during export and analysis.

## Risks / Trade-offs

- Native DuckDB and DuckDB-Wasm have independent release cycles. Check the produced database with the supported reader on both sides, publish the tested versions and pin a compatible storage level.
- Studio settings may reference fields changed by another product. Preserve the payload during data-only copies. On reopening, Studio validates the references and reports an incompatible layout without losing access to the portable data.

## Migration Plan

Read existing Studio v1 files directly and use the same v1 layout for newly exported projects in this slice. Add regression fixtures from a Studio export and a native export. Use them in both adapters to verify compatibility before switching Studio to the shared contract.
