# Configure chart series

## Why
Users need to distinguish plotted groups and curves independently of chart-wide appearance.

## What changes
Add a shared series appearance editor to Crossplot and Curve Plot. Allow a custom legend label, marker shape, size, opacity and color for each series, plus line width for curves.

## Impact
Builds on enhance-chart-controls in PR #22. This change affects the scientific-chart-controls capability and requires no new dependencies or schema migration. Reverting the change restores chart-wide controls. Independent queries and dataset overlays are future work.
