# Tasks

## 1. Core reader

- [x] 1.1 Add the pinned release reference, provenance metadata and bounded read-only transport. Test exact lookup with two versions, a withdrawn version, encoded parameters, configuration validation, and failure handling without exposing the publishable key.
- [x] 1.2 Load and validate all five sections. Test paging and empty sections with a synthetic snapshot. Verify missing or inconsistent pages, incorrect identities, invalid counts and over-budget responses fail before returning data. Document the native API and run Python tests and Ruff.

## 2. Research replay

- [x] 2.1 Add the notebook and documented offline command. Replay it in the locked environment without network access and verify the fixture's version, provenance, expected normalized observations and curve result.
- [x] 2.2 Document the opt-in live command. Verify the exact documented public release after checking applicable data terms and configuration. Record release identity, provenance and curve summary, or record the specific unavailable prerequisite. Keep fetched measurements and live outputs out of Git.
- [x] 2.3 Run strict OpenSpec validation and record actual verification results.

## Verification results

- Python 3.11.15 passed all 48 tests and Ruff. The synthetic protocol tests cover pinned identity, transport limits, malformed responses and incomplete sections.
- The locked Research environment replayed the synthetic snapshot with external connections and DNS blocked in the kernel. It verified one curve from 11 normalized observations, including the expected step diagnostics and original unit provenance.
- The live notebook and a native verification both completed for `mesaverde-2009/paired-0.2`, cataloged on 2026-12-12 at 02:27:20 UTC. The publisher is Kansas Geological Survey / US DOE. The catalog cites [the Mesaverde source workbooks](https://www.kgs.ku.edu/mesaverde/datalist.html) and [KGS Terms of Use](https://www.kgs.ku.edu/General/copyright.html). The public snapshot yielded 57,943 result rows, 47,541 normalized capillary observations and 758 compatibility curves. Assembly reported 2,089 missing axes and one segment with insufficient pairs. Live measurements and execution output stayed out of Git.
- Strict OpenSpec validation passed for this change.
