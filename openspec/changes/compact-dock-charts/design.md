## Design
A bottom separator resizes the Dockview layout with pointer or keyboard input. It affects the current workspace only. Charts fill their panel, and each chart title is shown in its tab. Keep curve quality counts available in a collapsed disclosure. Remove the curve data table from the plot.

## Rollback
Revert the presentation change. No stored data changes.

Dockview keeps a single tab group with a tab-strip menu. A curve-only source opens
an empty workspace with the same menu. The chart inspector starts minimized.
Automatic linear endpoints use an outward rounded 1/2/2.5/5 step, and log endpoints
use enclosing decades or convenient mantissas in a narrow range. Manual bounds
and original observations retain their precision. ECharts formats the existing
transformed numeric axis through its tick label formatter.
