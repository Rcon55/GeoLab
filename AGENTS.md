# Agent and contributor rules

- Read README, ROADMAP, DATA_POLICY and the relevant scientific specification before changing code.
- Keep the numerical core independent of UI and storage; avoid duplicate equations in frontend.
- Document equations, sources, units, signs, assumptions, validity ranges and failure cases. Never silently clip invalid values or infer measurement units.
- Separate raw measurements, computed values and synthetic fixtures. Never commit employer data, secrets or unlicensed datasets.
- Validate grouped by sample, well or field; never leak points from the same curve across train/test. Fit transforms only on training data.
- Add deterministic tests for edge cases and physically meaningful examples. Report test commands and actual results; do not claim unrun checks passed.
- Use feature branches/PRs after initialization. No paid resources, destructive changes, or new external data transfers without maintainer approval.
- Write code and primary documentation in English; Russian translations may be added. Prefer simple local-first tools.
