# Tasks

## 1. Core reader

- [ ] 1.1 Add the pinned release reference, provenance metadata and bounded read-only transport. Test exact lookup with two versions, a withdrawn version, encoded parameters, configuration validation, and failure handling without exposing the publishable key.
- [ ] 1.2 Load and validate all five sections. Test paging and empty sections with a synthetic snapshot. Verify missing or inconsistent pages, incorrect identities, invalid counts and over-budget responses fail before returning data. Document the native API and run Python tests and Ruff.

## 2. Research replay

- [ ] 2.1 Add the notebook and documented offline command. Replay it in the locked environment without network access and verify the fixture's version, provenance, expected normalized observations and curve result.
- [ ] 2.2 Document the opt-in live command. Verify the exact documented public release after checking applicable data terms and configuration. Record release identity, provenance and curve summary, or record the specific unavailable prerequisite. Keep fetched measurements and live outputs out of Git.
- [ ] 2.3 Run strict OpenSpec validation and record actual verification results.
