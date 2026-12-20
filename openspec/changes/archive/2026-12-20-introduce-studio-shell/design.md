## Context

The active Data Explorer branch contains React 19, TypeScript, Vite, ECharts and existing database, import and plotting components. The main branch may be behind it. Blueprint is the accepted direction; preserve existing behavior and evaluate actual current dependencies before editing.

## Goals / Non-Goals

Goals: shared desktop-first shell, consistent Blueprint tokens and controls, clear navigation, accessible compact layout, light/dark themes and route compatibility. Non-goals: replacing scientific charts or database APIs, implementing dockable panels, new authentication, model changes or rewriting the numerical engine.

## Decisions

- Use Blueprint Core and Icons; defer Table migration until scientific table needs and performance are assessed.
- Create a dedicated AppShell with sidebar, header and module content; keep scientific pages and data adapters independent of shell. Prefer React Router if it simplifies existing routing and state preservation; otherwise keep a tested minimal adapter.
- Centralize theme tokens and propagate them to existing ECharts components as feasible. Use user-selected light/dark setting with non-sensitive local persistence.
- Preserve existing routes /, /explorer, /datasets, /database, /manager and /capillary if present in the reconciled branch; preserve legacy hash navigation where implemented.
- Keep import/intake and source catalog distinct. Reuse existing modules and preserve in-memory local data on navigation; do not introduce implicit upload. Avoid placeholder pages for future features.
- Later Dockview workspace is a separate change with panel registry, identity linking and versioned layout persistence.

## Risks / Trade-offs

- Open PR overlap: reconcile before implementation and test parity.
- Blueprint compatibility, CSS collisions and chart resizing: verify dependency versions, isolate CSS and browser-test.
- Dense desktop layout may impair accessibility: keyboard focus, label controls, scroll and responsive fallback.
- Navigation remount could discard local data: preserve state or explicitly warn before destructive navigation.
- Rollback: revert shell commit; no backend/schema migration.
