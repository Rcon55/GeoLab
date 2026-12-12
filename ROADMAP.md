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

## Research database — cross-cutting track

The deployed PostgreSQL/Supabase research schema, intake and Database Browser are documented in [database architecture, standards and evolution](docs/architecture/database.md). Proposed order: P0 baseline DDL/migration reproducibility and security checks; P1 Energistics unit/semantic mapping; P2 intake, provenance and QC; P3 capillary analysis; P4 multivariate rock physics; P5 geology/interoperability; P6 reservoir analysis. These are proposed dependencies, not completed sprint gates. The immediate priority is P0–P2 alongside Capillary Lab; keep numerical core independent of storage.

## Sprint 02 — Capillary Lab (v0.1)
Import CSV/XLSX with explicit mapping and units; sample-level curves; baseline Leverett J, Brooks–Corey and van Genuchten; piecewise J; fit and validate with grouped splits; error metrics and export.

## Sprint 03 — multivariate petrophysics (v0.2)
Direct Sw prediction from measured properties; compare against baselines; physical constraints; uncertainty; independent sample/well/field validation.

## Later
Well logs, rock typing, geostatistics, material balance, CRM, reservoir surrogates and spatial analysis. Prioritize after evidence of user need. Explore voluntary data contributions, quality-based recognition, and versioned model extension interfaces; commercial modules are a separate future possibility. No paid infrastructure or product commercialization in Sprint 01.
