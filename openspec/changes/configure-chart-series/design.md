# Design

Each editor owns a map of optional overrides keyed by series ID. Crossplot IDs encode the grouping column and exact category. Curve Plot uses its existing curve identity. Labels are presentation fields and duplicate display names are disambiguated for the chart legend. Renderers resolve overrides over the current chart defaults.

Numeric curve coloring takes precedence over manual colors to keep the color scale interpretable. The editor retains the manual color for when numeric coloring is disabled. The same state drives the embedded and detached charts. Settings are session-local. No data contracts or scientific pairing rules change.
