## Why
The accepted Blueprint shell needs a flexible scientific workspace where several plots and tables can be viewed together without reimporting data or conflating scientific entities.

## What Changes
- Add Dockview-based analysis workspace with registered, independently configurable crossplot, histogram, table and structured experiment curve panels.
- Add /workspace for local in-memory data and a dockable mode in the authenticated database Query Builder.
- Support create, close, tabs, split, drag and resize; limit panel count to 12 for the initial session.
- Keep legacy Data Explorer and Query Builder modes intact. No layout persistence, cross-panel selection, cross-release joins, new backend or floating Dockview groups in this change.

## Capabilities
### New Capabilities
- `dockable-workspace`: session-scoped analytical panels and source boundaries.
### Modified Capabilities
- None.

## Impact
Depends on accepted Studio shell PR #20. React frontend, lockfile, routes, existing visualization components and browser tests. No scientific equation or API/schema changes. Revert the focused PR to roll back.
