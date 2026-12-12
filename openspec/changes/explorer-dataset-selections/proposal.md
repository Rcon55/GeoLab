## Why
Explorer currently shares its local uploader with Import and only analyzes one file. Users need to compare independently filtered populations from multiple sources.

## What changes
Give Import sole ownership of file parsing and register validated local tables at the app level. Offer local tables and authenticated database releases in Explorer. Add source-specific filters and unit-aware crossplot overlays.

## Impact
The existing chart stack and authenticated database views are reused. No schema migration or dependency change is required. Reverting this change restores single-file analysis. Persistent storage, cross-source joins and multi-step curve overlays are out of scope.
