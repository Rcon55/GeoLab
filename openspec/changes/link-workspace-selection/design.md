# Design

A workspace owns selected rows and category membership, scoped to its immutable source snapshot. Local row identifiers use the original source order within that snapshot. Table projection keeps each source index through filtering, sorting and pagination. Axis changes alter a plot's visible points without changing selection. A point without valid coordinates for a plot remains selected in compatible panels. A workspace created for another source has its own state.

Each row can belong to one named category. Assigning a category replaces the previous assignment. Category colors are shared across Crossplots and remain after clearing the active selection. A category can be recalled as the active selection or removed from selected rows. The chart uses the same source indices for area selection, point clicks and selection highlights.
