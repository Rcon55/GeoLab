# GeoLab Studio — accepted frontend direction

Status: BlueprintJS selected by maintainer, 2026-12-12. This document describes the target, not shipped functionality. Dockview and ECharts are the agreed complementary tools; validate integrations in the implementation change.

## Product structure

GeoLab is a scientific engineering workspace, not a marketing site or a reporting-only dashboard. Desktop-first interaction is the priority. Keep the public overview/documentation separate from daily work.

| Module | Responsibility | Existing route to preserve or redirect |
| --- | --- | --- |
| Home | Recent datasets, workspaces, entry points | / |
| Import / Data Manager | Local file parsing, explicit mapping/units, validation; separately authorized server intake | /manager; local import currently /explorer |
| Database | Browse releases, samples, experiments and measurements | /database |
| Sources | Research sources, DOI, publisher, rights, provenance and reviewed catalog | /datasets |
| Workspace | Query/filter, linked graphs and tables, saved layouts | /explorer (transition path) |
| Modeling | Capillary lab and future petrophysical models | /capillary |
| Quality | Validation issues and quality views; separate page when warranted | future |

Navigation: collapsible left sidebar, compact header/context actions, central work area and optional inspector. Do not add empty future modules just for appearance. Route changes must retain deep links and document migration.

## Visual system

Use Blueprint Core, Icons and Table where suitable; one primary UI library. Centralize design tokens and theme adapters for Blueprint, Dockview and ECharts. Proposed starting defaults: Inter/system fallback, 13–14 px text, small spacing, restrained borders, minimal shadows, neutral slate with blue accent and semantic warning/error colors. Tune for legibility and accessibility; color alone never conveys selection or quality. Provide light and dark theme, export-friendly chart styling and keyboard navigation. Do not copy Petrel branding.

## Workspace

Use Dockview for tabs, split/dock/resize and layout serialization. Start with crossplot, histogram, curve plot and data table; panel instances have independent configuration and stable IDs. Add/close/move/resize panels; expand and restore where supported. Floating/pop-out panels are deferred until tested. Use ECharts for scientific charts with explicit quantities, units, scale and missing-data handling.

Keep dataset/source, query/selection, workspace, and panel settings distinct. Source -> dataset/release -> reproducible selection -> workspace. Shared filters and linked highlighting should operate via stable namespaced entity IDs and explicit entity relationships, not visual row offsets. A selected sample may map to multiple experiments/curve points; do not infer matches. Separate temporary selection, persistent filters and saved groups. Allow independent panel queries/scopes where needed.

Persist versioned workspace JSON (dataset/release references, query, filters, panel configuration, dock layout, schema version). Do not persist raw scientific datasets or credentials in layout storage. Start local-first with graceful reset/recovery and explicit export/import later. Shared workspaces and multi-user server persistence need their own approved spec. Plan templates: general petrophysics, capillary analysis, QA and model comparison.

## Boundaries and dependencies

React/TypeScript/Vite remain the frontend foundation; ECharts is already in the active Data Explorer branch. Keep Python numerical core, data adapters, query logic, panel registry and UI shell separate. Blueprint Table is a candidate for scientific tables; measure virtualized performance and keyboard behavior before replacing existing tables. React Router and Zustand are candidates for routing and workspace state; React Hook Form/TanStack Query are optional, not required upfront. Do not introduce all dependencies at once.

## Delivery sequence

1. App shell and Blueprint migration with functional parity and route compatibility.
2. Separate data workflows and improve navigation/import/database/source views.
3. Dockview workspace and reusable panel registry.
4. Linked selection and query/identity semantics.
5. Versioned local workspace persistence, templates and reproducibility.
6. Scientific tools, model comparison and future extensions.

Existing Data Explorer PR must be reconciled before applying shell changes. No database redesign or new infrastructure is implied by this decision.

## Shell implementation notes

The shell retains the existing lightweight routing adapter. `/import` is the local intake and preview entry point. Validated tables can be added to the in-memory application registry and selected in `/explorer`. Authenticated scientific releases appear in the same dataset picker and are read on demand. Explorer selections carry independent filters and can be overlaid with explicit unit mapping. `/manager` remains distinct, restricted server intake. Theme and navigation preferences contain no measurement data. Scientific chart canvases retain a light scientific plotting palette in both interface themes; detached windows follow the surrounding UI theme. Blueprint Core 6.19.0 and Icons 6.17.0 support React 19, use Apache-2.0 and are pinned in the npm lockfile. Dockview, full table migration and a redesigned multi-panel workspace remain follow-up changes.
