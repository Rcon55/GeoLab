# Model extensions — design proposal

Status: proposed architecture; no commercial implementation or paid resources approved.

GeoLab-owned core remains Apache-2.0; Studio is licensed separately, see [licensing](../../LICENSING.md). Keep future proprietary implementations and weights in separately controlled repositories/artifacts, with independent licenses and documented dependency compliance. Do not publish proprietary code or weights to the public repository or ship them to a browser if secrecy is required. Existing Apache releases remain reusable. Third-party data rights, patents and contributor ownership require independent review.

Use a small versioned model contract: model ID/version, input schema and units, parameter schema, capability/availability, output schema, diagnostics, physical assumptions, validity bounds, uncertainty, provenance and execution mode (local native / browser / remote). Validate errors explicitly. Open implementations must remain usable without a paid service. Remote adapters must explain which fields leave the device and require authorization, with no automatic reuse for training.

Start with plain Python protocols/functions only when at least two concrete models justify abstraction. Later evaluate optional Python packages (entry points), remote APIs and customer-hosted adapters. Do not add billing, authentication or remote execution to Sprint 01. Vercel Hobby remains non-commercial only; reassess hosting before any commercial offering.
