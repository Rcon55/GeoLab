# Tasks

## 1. Shared contract

- [ ] 1.1 Move the portable v1 schema and data metadata rules to Core. Verify that native and browser builds use the same schema and pass shared fixtures for units, conversion statuses, stable IDs, version failures and pinned releases.
- [ ] 1.2 Separate browser file/database IO from Studio layout handling. Verify that the browser adapter can be used without Studio imports and that existing Studio v1 exports still open with the original panels and data.

## 2. Native IO and Research

- [ ] 2.1 Implement native bounded reading and staged checkpointed export. Test data-only copying, opaque workspace preservation, file compatibility and failure cleanup when an output file already exists.
- [ ] 2.2 Add a locally executable Research example using the supported Core API. Verify that the notebook reads original and typed values, writes a project, and runs in the locked Research environment with the fixture and the dependencies already present.

## 3. Interoperability

- [ ] 3.1 Run Studio export → Research read and re-export → Studio reopen, and Research creation → Studio open. Verify source values, units, conversion states, measurement IDs, pinned references and Studio-only settings in the appropriate steps.
- [ ] 3.2 Run the shared workflow with the synthetic project of at least 3 GiB. Verify bounded native reads and exports, browser reopen and matching measurements. Document tested engines, resource usage, compatibility limits and rollback evidence.
