## Context
Blueprint shell is accepted but PR #20 is not yet merged at branch creation. Stack this PR on the shell branch; retarget after integration. Dockview React 8.11.1 is the chosen dependency, subject to npm/build verification.

## Decisions
- DockWorkspace owns the Dockview instance, monotonic panel IDs and placement. Static panel registry uses existing scientific crossplot/curve renderers and histogram computation; table is paginated. Panel params contain references to in-memory source, not serialized raw data.
- Each instance maintains independent settings. S02 defines stable cross-panel selection and explicit relationships through `add-measurement-identity-and-relations`. Local source revision remounts its workspace. Generic CSV curves require an explicit experiment/step mapping; no inferred identifiers or grouping.
- Database workspace uses the existing explicit scalar group pair and release-scoped experiment data. Curve panels use existing exact step pairing. No new fetches; auth boundary remains QueryBuilder and logout/reload/leave disposes its data and panels.
- Local /workspace shares the mounted import session; switching routes retains panels. Session only. Closing a panel discards settings. Dockview tabs/splits use always rendering; native docking with floating groups disabled. Theme follows Blueprint; canvas remains light.
- Add with explicit placement or drag tabs to dock; limit 12 panels, close to recover. Responsive panels scroll internally. Later changes: persistent versioned layout, stable-ID cross-panel linking, independent scientific query definitions, full Blueprint table.

## Risks
- React/DOM compatibility and resize: validate with real browser and existing charts.
- Hidden route and source changes: test local navigation and clear. DB security: test logout removes panels.
- Large data and many panels: paginated tables, bounded panel count, existing data limits.
