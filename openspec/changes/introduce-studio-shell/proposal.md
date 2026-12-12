## Why

GeoLab is growing from a prototype into a desktop-first scientific application. The existing Data Explorer branch already has separate routes and scientific components, but the overall interface still follows a landing-page layout. Establish a coherent shell before building a flexible analytical workspace.

## What Changes

- Adopt BlueprintJS as the primary UI system, with a compact theme and consistent navigation.
- Separate entry points for import/intake, database, source catalog, analysis and modeling while preserving current routes or tested redirects.
- Preserve current scientific behavior, dataset access and local-data protections.
- Establish a reusable shell and workspace entry point; prepare interfaces for later Dockview integration.

## Capabilities

### New Capabilities
- `studio-shell`: shared application navigation, theme, route compatibility and module entry points.

### Modified Capabilities
- None: baseline specs will be established from verified existing behavior, not assumed.

## Impact

Frontend apps/web, styles, routing, dependency lock and browser tests. Requires reconciliation with active Data Explorer work (PR #13 at drafting time). No new backend, schema migration, paid service, or data transfer. No implementation of Dockview, linked selection, persistence, new scientific models or import pipeline redesign in this change. Rollback by reverting the focused shell PR without changing numerical/data contracts.
