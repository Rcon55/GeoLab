# Enhance chart controls

## Why
Improve scientific plotting independently of Studio shell and dockable workspace work. Maintainer requested implementation of the chart roadmap.

## What Changes
- Numeric curve color by explicit sample-level measurement group, display units and linear/log scale.
- Common grid, legend, tick interval and marginal histogram controls in both chart editors.
- Preserve existing exact pairing, provenance, manual bounds and detached windows.

## Impact
New scientific-chart-controls capability. No schema, dependency, shell or external data changes. Coordinate with introduce-studio-shell and introduce-dockable-workspace; no edits to routing or layout. Revert the feature commit for rollback. Crossplot third-variable color, linked selection, persisted configuration and per-curve overrides remain later changes.
