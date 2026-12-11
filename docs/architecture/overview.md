# Architecture

Modular monorepo: src/geolab (Python), apps/web (React/TypeScript/Vite), research (Marimo later), datasets (manifests and synthetic fixtures), docs (science and decisions).

Browser-first: Vercel serves static files; a Pyodide proof of concept loads the same Python source and runs in the browser. Evaluate load latency, compatibility, worker isolation, failure handling and numerical parity before adopting it for large analyses. No backend, database, auth or paid service for now.

Local native Python remains the reference implementation. Future backend is an adapter, not a new numerical implementation. Use Parquet for reviewed tabular data; CSV for small fixtures. Version code and dataset metadata independently.

Confirmed: Apache-2.0 for project code. Provisional decisions: English primary docs; Vercel Hobby only for eligible non-commercial use; fallback static hosting. Review each at release.

See [model extensions](model-extensions.md) and [data contributions](data-contributions.md) for future design proposals. Neither requires paid infrastructure or a backend in Sprint 01.

Visualization: Apache ECharts is the default 2D renderer. See [visualization ADR](visualization.md) for the adapter boundary and specialized engine benchmark plan.
