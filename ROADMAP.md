# Roadmap

## Sprint 01 — Foundation (v0.0.1)
Goal: public prototype, reproducible local development, CI, data governance and a browser Python feasibility experiment.
- GL-001: vision, roadmap and architectural decisions.
- GL-002: Apache-2.0 approved by maintainer on 2026-12-11; document contribution policy and code/data separation.
- GL-003: monorepo and minimal Python and web scaffolds.
- GL-004: AGENTS.md and scientific quality rules.
- GL-005: Python dependency lock, lint and tests.
- GL-006: React/TypeScript/Vite scaffold; UI toolkit only when needed.
- GL-007: CI for Python and frontend; verify runs.
- GL-008/009: public prototype and Vercel integration (Hobby only if eligible).
- GL-010: browser Python experiment, benchmark cold start and numeric parity.
- GL-011/012: source catalog, metadata contract, Capillary Lab specification.

Exit: clean builds and tests, public URL, demonstrable calculation in browser, documented licensing and data provenance. Do not claim release until all gates pass.

## Sprint 02 — Data Explorer and contribution preparation
Local CSV/XLSX import, explicit format and units, QC, crossplots, numeric-only local export and pseudonymization preview. No uploads. First slice: bounded UTF-8 CSV; full schema and Excel follow.

## Sprint 03 — Capillary Lab (v0.1)
Import CSV/XLSX with explicit mapping and units; sample-level curves; baseline Leverett J, Brooks–Corey and van Genuchten; piecewise J; fit and validate with grouped splits; error metrics and export.

## Sprint 04–06 — Benchmark, contributions, multivariate petrophysics (v0.2)
Build comparable cohort benchmarks, reviewed open contribution workflow and provenance before any restricted-data service.
Direct Sw prediction from measured properties; compare against baselines; physical constraints; uncertainty; independent sample/well/field validation.

## Research database — cross-cutting track

See [database architecture, standards and evolution](docs/architecture/database.md) for the deployed scientific model and proposed P0–P6 dependencies: verify existing migrations and hosted security, semantic/unit mapping, intake and QC, capillary analysis, multivariate rock physics, geological interoperability and reservoir analysis. These priorities complement the sprint sequence above; they are not completed gates or a replacement sprint schedule. Existing database migrations and tests are under [database](database/README.md).

## Later
Well logs, rock typing, geostatistics, material balance, CRM, reservoir surrogates and spatial analysis. Prioritize after evidence of user need. Explore voluntary data contributions, quality-based recognition, and versioned model extension interfaces; commercial modules are a separate future possibility. No paid infrastructure or product commercialization in Sprint 01.
