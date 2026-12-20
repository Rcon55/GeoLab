## Why
The axis builder combines source unit declarations and display configuration. Petrophysical analysis requires a stable measurement representation and independent display units.

## What changes
Declare local column quantities and original units in Import. Normalize identified measurements to canonical units. Add display profiles and axis overrides to Explorer and render filtered tables using the selected profile.

## Impact
Extends explorer-dataset-selections. Uses the existing release units and chart components. No database schema or data migration is required. Reverting restores canonical-only overlay display. Other modules retain their current unit settings.
