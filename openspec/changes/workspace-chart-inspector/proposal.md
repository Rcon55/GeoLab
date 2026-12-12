# Workspace chart settings

## Why
Repeated settings inside each docked plot use space needed to view data and compare plots.

## What changes
Add a single collapsible chart settings panel to the Dockview workspace. Users choose which open chart to configure. Crossplot, histogram and curve plots retain independent settings. The shared panel includes the per-series appearance and numeric curve color controls developed in the chart feature branch. Standalone and detached chart editors keep their existing controls.

## Impact
Builds on the Dockview workspace in PR #21. No persistence, backend or data contract changes. Revert this change to restore per-chart workspace controls.
