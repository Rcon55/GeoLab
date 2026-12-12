# Architecture

Modular monorepo: src/geolab (Python), apps/web (React/TypeScript/Vite), research (Marimo later), datasets (manifests and synthetic fixtures), docs (science and decisions).

Browser-first: Vercel serves static files; a Pyodide proof of concept loads the same Python source and runs in the browser. Evaluate load latency, compatibility, worker isolation, failure handling and numerical parity before adopting it for large analyses. The original Sprint 01 prototype had no backend or database. A separate Supabase-backed research database, admin intake and Database Browser now exist in the deployed environment; see [database architecture, standards and evolution](database.md). Keep database use optional for local scientific calculations; no paid resources without maintainer approval.

Local native Python remains the reference implementation. Future backend is an adapter, not a new numerical implementation. Use Parquet for reviewed tabular data; CSV for small fixtures. Version code and dataset metadata independently.

Confirmed: Apache-2.0 for project code. Provisional decisions: English primary docs; Vercel Hobby only for eligible non-commercial use; fallback static hosting. Review each at release.

See [model extensions](model-extensions.md) and [data contributions](data-contributions.md) for future design proposals. These remain proposals; the deployed database does not make either proposal an implemented feature.
