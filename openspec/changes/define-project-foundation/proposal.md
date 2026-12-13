## Why

GeoLab needs durable product boundaries and a shared delivery process before Studio and Research evolve independently. The existing architecture describes the browser application and numerical core but does not yet define portable Studio projects or Research as a product direction.

## What Changes

- Record modular domain-driven design and the responsibilities of Core, Studio and Research.
- Align agent instructions, issue tracking, OpenSpec and the roadmap with those responsibilities.
- Describe project portability, notebook execution and notebook sharing as future work requiring separate proposals.

## Capabilities

### New Capabilities

None. This change updates project documentation and development rules.

### Modified Capabilities

None. Product behavior and data contracts remain unchanged in this change.

## Impact

Documentation, repository guidance and OpenSpec project context. No runtime dependencies, migrations or external services. Future Studio portability builds on the existing workspace and data intake flows. Research builds on the native Python core and reviewed public releases. Revert the documentation change to roll back the guidance.
