# Tasks

## 1. Contract and input adapters

- [x] 1.1 Define Core observation and identity types. Test source provenance, signed pressure and unknown phase/basis with synthetic data.
- [x] 1.2 Implement explicit local and release mappings. Test equivalent kPa/percent and Pa/fraction inputs and verify unsupported units produce diagnostics without modifying source input.

## 2. Assembly and compatibility

- [x] 2.1 Implement ordered pairing and structured diagnostics. Test distinct releases and segments, ambiguous steps, mismatched conditions, quality flags, zero and the two-pair minimum.
- [x] 2.2 Use a shared synthetic fixture for native Core and existing Studio assembly. Verify order, data identity within each source, pairs and gap reasons. Record intentional QC differences, including checks from PR #27 outside this slice.
- [x] 2.3 Document the Python entry point, expected units, diagnostic meanings and downstream rollout. Run Python tests and lint, Studio unit tests and strict OpenSpec validation. Any later browser caller switch must run the browser baseline before rollout.
