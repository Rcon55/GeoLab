# Design

The owning chart swaps the axis variables, bounds, scales, reversal, grid, tick step and marginal histogram visibility as one React event. Curve Plot also swaps display units. Its curve identity is independent of axis order, preserving series appearance and visibility. Crossplot clears the brush, as with other axis changes. The Explorer swaps the per-selection source mappings and units when transposing a projected overlay. The overlay editor retains its settings across the swap. Source measurements and scientific pairing rules are unchanged.
