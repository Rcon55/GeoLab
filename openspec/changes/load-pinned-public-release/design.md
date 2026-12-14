# Design

## Context

The public projection exposes a catalog and page index through the Supabase Data API. Studio already uses these endpoints. The capillary assembler consumes normalized observation rows and remains independent of HTTP and the Research notebook.

## Goals / Non-Goals

Keep retrieval at Core's data-adapter boundary and publish a small Python contract for an exact release and its sections. Research owns the notebook and its documented replay. Existing portable project references represent provenance and can be passed by the caller to the reader explicitly.

## Decisions

- Use a small standard-library HTTP transport behind a replaceable request function for offline tests. The live caller supplies a Supabase HTTPS project URL and a publishable key of the same kind Studio uses. Make bounded GET requests to the two existing public views. Disallow redirects. Maintain request timeouts and per-response byte limits. Never include key contents in errors or notebook output.
- Require the exact ID and version in the catalog and every snapshot query. Encode query parameters as values and verify returned identities before assembling sections. Use the current public page conventions, including the empty page for an empty section. Protect memory with the existing 100,000-record budget and the page index limit. Distinguish an unavailable release or missing snapshot from invalid responses and transport failures.
- Preserve returned values and provenance. Pass only the loaded results to the existing capillary adapter. Keep release metadata with the notebook result so the data source can be identified separately from the scientific output.
- Use one committed synthetic snapshot for protocol tests and the default notebook replay. Take the live reference from the documented Mesaverde snapshot `mesaverde-2009/paired-0.2`. Run that verification through explicit configuration when the exact release and its data terms are available. Keep live measurements and output cells out of Git.

## Risks / Trade-offs

The public API exposes page identifiers and counts without a content hash. Identity and count checks expose incomplete or inconsistent responses. They cannot prove that a publisher left all contents unchanged under a reused version. Record the exact published identity and metadata and fail if the version disappears. Network availability and catalog withdrawal can prevent the live replay. Offline replay remains independently verifiable.

## Migration Plan

Deploy the native client and example without schema or view changes. Remove both together to roll back. Existing Studio and Research workflows continue to use their current entry points.
