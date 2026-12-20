# Configurable histograms

## Why
Petrophysical measurements can span several orders of magnitude. Users need bins suited to that range and a way to compare samples and cumulative distributions.

## What changes
Dockview and standalone distributions share histogram settings. Users can choose linear or logarithmic axes, set X bounds and bar spacing, compare two groups of one measurement, and show their cumulative percentages.

## Impact
Extends scientific-chart-controls and builds on the workspace chart inspector. Existing data sources, units and row selections carry through. The current workspace provides one table. Group comparison uses two exact category values from that table. No dependencies, data migrations or saved formats change. Revert the feature to restore the existing histogram.
