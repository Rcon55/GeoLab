# Design

The histogram editor owns per-instance settings and renders controls in the workspace inspector or inline. Identical bin edges cover all displayed groups. The existing numeric binning helper creates arithmetic or geometric edges in source units. Manual X limits restrict the plotted population, with excluded rows reported by reason. On log X, zero and negative values are excluded. Log Y shows positive counts; the visual baseline is 0.5 and zero-count bars are omitted.

Each bin reserves equal slots for each selected group. The configurable gap is a percentage of each bin's screen width. Cumulative curves are stepped, use a separate linear 0–100% axis, and divide each running total by that group's count inside the plotted X range. Groups with zero eligible values have no cumulative curve. The legacy summary in standalone mode continues to report quantiles for the current row scope across the whole selected column.
