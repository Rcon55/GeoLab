# GeoLab — agent and contributor rules

## Orientation
- Read README.md, ROADMAP.md, DATA_POLICY.md, CONTRIBUTING.md, the relevant architecture/scientific documents and OpenSpec artifacts before changing code. Inspect the actual branch, dependencies and existing behavior; main may lag active PRs.
- GeoLab is an independent, open, browser-first scientific workspace for geology, petrophysics and reservoir analysis; not validated for operational decisions.
- Пишите новые GitHub Issues, описания PR, артефакты OpenSpec, документацию и обсуждения проекта в первую очередь на русском. Код, технические идентификаторы и служебные маркеры инструментов сохраняйте на английском. Переводы связывайте с исходным документом и его версией. Существующие документы можно переводить постепенно.

## Product boundaries
- Follow the modular DDD boundaries in [architecture overview](docs/architecture/overview.md). Keep product state in its owning module and exchange data through explicit contracts. Move existing code when a change needs the boundary.
- Core owns scientific models, data tools and their shared contracts. Studio and Research call Core through supported interfaces. Keep Core independent of their UI, project state and notebook runtimes.
- Studio is a single-user, local-first product. Keep user projects, imported private data and calculations on-device. Project export and reopen are planned capabilities. Fetching public releases and authorized server intake are separate flows.
- Research is the planned notebook product. Reuse supported Python model and data interfaces. Keep local execution and private inputs local. Shared publication needs a separate approved workflow with explicit user action and review of inputs and outputs. See [Research architecture](docs/architecture/research.md).

## Spec-driven development (required)
- Use OpenSpec (spec-driven schema) for features, architectural changes, UI workflows, API/schema changes and scientific behavior changes. See [workflow](docs/development/openspec.md) and [configuration](openspec/config.yaml).
- Check GitHub Issues, overlapping OpenSpec changes and open PRs before starting. Issues own backlog and priority. OpenSpec owns agreed behavior and implementation checklists. PRs own verification evidence and review. Link the relevant records.
- Within assigned work, agents may create GitHub issues for concrete outcomes or follow-up work and open draft PRs without separate approval. Check for duplicates and link the relevant OpenSpec change where applicable.
- Explore existing implementation, then produce proposal, design, delta specs with SHALL/MUST and Given/When/Then scenarios, and a testable task checklist. Identify affected capabilities, data contracts, migration/rollback, dependencies and non-goals.
- Do not implement a new proposal until the maintainer approves its scope or explicitly requests implementation. Ask only for unresolved material scientific, security or architectural decisions. Keep changes focused; coordinate open changes and PRs.
- Implement the agreed tasks, keep artifacts consistent, run relevant tests/builds, and report actual results. Check off only completed, verified tasks; document blockers. Archive and sync specs only after verification and maintainer acceptance. Never treat an active proposal as shipped functionality.
- Small typo/comment-only fixes or mechanical maintenance without behavior changes may use a small PR without a new OpenSpec change; record why. Bug fixes changing behavior need a regression scenario, updating an existing spec/change or creating one.
- When using an OpenSpec change for documentation or tooling without a behavior change, set `skip_specs: true` and explain the scope in the proposal.
- Use feature branches/PRs. Do not merge without maintainer approval. No paid resources, destructive changes, new external data transfers or production migrations without explicit approval.
- Make focused local commits after completed, verified steps. Push only after the maintainer approves publication for the work at hand. Keep machine-local configuration and credentials out of commits.

## Studio architecture — accepted direction
- React + TypeScript + Vite; BlueprintJS (core, icons, table where appropriate) is the sole primary UI system. Do not add Mantine, Ant Design, shadcn/ui or a competing UI system without an approved architecture change.
- Dockview for IDE-style tabs, docking and resizable analytical panels; Apache ECharts for plots. Preserve existing scientific components, API contracts and visualization behavior. Introduce libraries incrementally, verify React compatibility, licenses and builds, and update lockfiles.
- React Router, Zustand, React Hook Form and TanStack Query are candidate supporting tools; use when justified, not mandatory dependencies. Keep domain state independent of UI libraries. See docs/architecture/studio.md.
- Desktop-first, compact and accessible engineering UI: collapsible sidebar, persistent navigation, contextual toolbars/properties, light/dark themes, readable keyboard focus, explicit units and scientific legends. No marketing landing page as primary working screen. Mobile may offer reduced layouts but never silently lose data.
- Закладывайте локализацию в дизайн новых пользовательских сценариев. Выносите пользовательские строки в каталог переводов, используйте стабильные ключи и предусмотрите подстановки и формы множественного числа. Проверяйте переключение языка и запасной перевод для отсутствующей строки. Переключение языка сохраняет состояние проекта и рабочей области, научные значения и выбранные единицы.
- Separate import/intake, database browsing, source catalog/provenance, analytical workspaces and modeling. Preserve existing URLs or document tested redirects. Keep local analysis distinct from authorized server-side ingestion.
- Workspaces have multiple independent instances of registered panels (crossplot, histogram, curve plot, table initially), configurable axes/units/scale, shared selection and filters with explicit scope. Use stable namespaced sample/experiment/measurement identities, not row offsets; distinguish selection from filtering and missing values from zero. Never accidentally join unrelated measurements.
- Save versioned workspace configuration (layout, panel settings, query/filter and dataset/release references) separately from raw data. Local-first persistence initially; shared/server storage only through an approved change. Keep model/compute engine separate from React, Dockview and ECharts.

## Scientific integrity and data
- Keep the numerical core independent of UI and storage; avoid duplicate equations in frontend. Native Python is the reference implementation; Pyodide is an adapter, subject to parity tests and responsiveness.
- Document equations, sources, units, signs, assumptions, validity ranges and failure cases. Never silently clip invalid values or infer measurement units. Explicitly distinguish measured, derived, predicted and synthetic values.
- Separate raw measurements, computed values and synthetic fixtures. Never commit employer data, secrets, personal/confidential or unlicensed datasets; follow DATA_POLICY.md. Do not implicitly upload data or add telemetry.
- Preserve originals where permitted, provenance, rights evidence, versions and measurement identity. No public redistribution without review and authorization.
- Validate grouped by sample, well or field; never leak points from the same curve across train/test. Fit transforms only on training data. Add deterministic tests for edge cases and physically meaningful examples.

## Quality and delivery
- Prefer small typed modules, reusable components, strict TypeScript, explicit loading/empty/error states, accessible controls and minimal dependencies. No large unrelated refactors.
- Use existing test conventions and actual package scripts. Python: uv sync --group dev; uv run pytest; uv run ruff check . . Frontend: npm --prefix apps/web ci (when lockfile exists; otherwise install); npm --prefix apps/web run build; run test and test:browser if defined. Check actual scripts before invoking. OpenSpec: openspec validate <change-id> --strict (where installed).
- UI changes require browser checks of representative desktop layouts, light/dark, navigation and preserved state; verify resize and linked selection where relevant. Test on synthetic/cleared data, not confidential datasets.
- PR summary: scope, OpenSpec change ID, affected files/contracts, test commands/results, UI evidence where applicable, limitations and rollback. Never claim unrun checks passed.
- Prefer simple local-first tools and preserve the licensing split in [LICENSING.md](LICENSING.md): Apache-2.0 for everything except Studio (`apps/web`), PolyForm Noncommercial 1.0.0 for Studio. Do not copy Studio code into Core or other Apache-2.0 directories without maintainer approval; review third-party terms separately.
