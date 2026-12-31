# Data platform: migration and application history

**Current-state note (2026-12-12):** the historical sections below record incremental design and migration decisions. A live Supabase project now exists; the [deployed schema snapshot, industry standards and development roadmap](../docs/architecture/database.md) describe the inspected state. Statements below about infrastructure not yet created or verified are historical, not a current status report. The checked-in migrations 001–005 and tests are the repository baseline; reconcile with hosted history before applying anything to an existing database.

PostgreSQL is the relational store. Proposed managed host: Supabase Free (500 MB database / 1 GB object storage at review date 2026-12-11; inactivity pause applies). No account, project, bucket, credentials or remote database created yet. Neon is an alternative. Stay on free plan; no billing activation. PostgreSQL migration 001 is provider-independent, private schema geolab, RLS enabled and no client grants. Do not expose schema or connection strings to browser. SQL tests run against disposable PostgreSQL 16 in CI. Before any production import, review schema, file-level rights gates, authenticated admin ingestion, reviewed public API, backups and limits. Release status constraints are a minimal safeguard, not a complete publication gate; file-level review and validation must be checked by the future publish transaction. No public write endpoints.

Raw authorized files remain in ignored local cache or private object storage; source metadata/checksums and normalized measurement tables in PostgreSQL. Large standardized files (Parquet, LAS, images/cubes) use object storage and reviewed Hugging Face/Zenodo releases. Keep published scientific snapshots separate from mutable app data. Browser analysis remains local, only explicitly loaded open data are fetched. Future user workspaces/auth and contributions require separate opt-in, policies and review. Schema is provisional; do not collapse repeated measurements or infer units. Next: inspect first permitted datasets, implement source-specific loaders and repeatable import transaction.

## Schema revision 002
The maintainer has created a Supabase project; no remote migration or credentials have been verified. Run 001 then 002 on a fresh project; if 001 already ran, only run 002 after verifying legacy scientific tables are empty. 002 aborts atomically if they contain data. Do not run on a nonempty legacy database without a lossless migration. See [contract](../docs/science/petrophysics-data-contract.md). Do not expose private geolab schema or import data until tests and rights review pass. Dictionary bounds are intended as controlled, versioned admin metadata; changes need explicit migration and existing-value revalidation.

## Read-only catalog connection (003)
Apply 003 after 001/002 in Supabase. The only browser-readable table introduced is public.geolab_published_catalog; it is deliberately empty and contains metadata, not measurements. The private schema remains unexposed. No public writes, no automatic copy from staging, no publication procedure yet. A dedicated projection was chosen over a privileged RPC or server-side database credential for this small read-only slice. Only a reviewed owner-controlled publication process may populate it, after complete file-level rights and data validation. Do not manually copy unreleased rows into this projection. In Vercel set VITE_SUPABASE_URL to project HTTPS URL and VITE_SUPABASE_PUBLISHABLE_KEY to the sb_publishable_ key in Preview (and later Production). These values are public build-time configuration; never put a secret or database password in VITE_ variables. Redeploy to incorporate values. Open Data > Load published catalog should show an empty connected catalog. Keep private buckets private. Live connection not yet verified. Server-side API/credentials for ingestion and measurement queries remain future work.

## Administrative intake (004, Supabase only)
Private buckets raw-datasets and processed-datasets must exist. 004 creates a database-owner managed UUID allowlist, owner-scoped draft and file reservation tables in public with RLS, and raw storage insert/read policies. No self-enrollment, no client update/delete, no automatic scientific import or publication. Create the maintainer in Auth > Users manually, then an authorized owner inserts their exact UUID in public.geolab_admins. Never assign all authenticated accounts or match email automatically. Login uses password grant, in-memory short-lived access token, no refresh or persistent browser storage; logout revokes local session when reachable. Registration preserves rights evidence but is not rights approval. Upload is explicit, 6 MiB application/reservation limit (not global bucket limit), original bytes, client SHA-256, unique reserved key, no overwrite. Failure may leave reservation without object; verify Storage and checksum before promotion. No public reads of drafts; no access to processed bucket from browser. CI simulates roles/auth.uid and storage metadata, not actual hosted Auth/Storage. Hosted positive login/upload requires real authorized maintainer account and an approved source. Do not run mock on hosted Supabase.

> Studio больше не содержит страниц Database Browser, Query Builder и Data Manager и не запрашивает вход (изменение `introduce-object-panel`). Разделы ниже описывают миграции 004 и 005 и прежний интерфейс. Таблицы, представления и политики доступа в базе не менялись.

## Database Browser (005)
Seven public security-invoker read views over private geolab tables. Underlying SELECT policies require membership in geolab_admins; anon has no view grants. Authenticated has SELECT grants on underlying tables but no schema USAGE and no scientific writes. Do not expose geolab schema in Data API. All release statuses are visible only to approved admins. Browser /database uses existing password sign-in, memory-only separate session, bounded pages of 100 (+1 sentinel), explicit release/sample/experiment/property filters, original value/unit, conditions, provenance and detail drilldown. No data copy or public publication. No automatic joins for crossplot yet. Leaving route clears browser state. Existing four validation functions pin search_path. SQL tests use disposable fixture roles. Live hosted Auth/REST must be verified separately.

## Query Builder v0.1 (no new migration)
Database Browser → Query Builder → Load query fields reads bounded pages from the same admin-only views. Up to 5,000 rows per view; no silent truncation, duplicate record keys or mismatched sample/result counts. Runs in memory in browser. Scalar groups preserve property, unit, method, phase, bases, direction, constituent, pressure conventions, origin, quality, branch, reported protocol/instrument/preparation, condition values and fluid descriptors. Multi-step/cyclic/MICP curves, rejected/suspect and invalid records are excluded. Missing conditions remain unknown. Exactly one value per group per sample; missing/ambiguous samples excluded with counts. Explicit well filter; provenance carried in paired table. Existing ECharts Crossplot and Distribution components reused within authenticated workspace, including selection and detached window. No public access, model fit, general-purpose SQL, saved queries or large-scale server-side joins yet. Reads across views are not a single transactional snapshot; do not modify staging release while querying. Full curve queries follow separately.

## Curve Plot v0.1
Database Browser → Query Builder → Load query fields → Curve Plot. Reuses same bounded authenticated read-only input. Available axes discovered from observed multi-step experiments, grouped by canonical property/unit/method/phase/basis/direction/constituent/pressure convention/origin. Pair exact dataset/version/experiment/step/replicate, separate branch/cycle/repeat, require same effective condition-set identity on paired axes (both unknown allowed with warning). Exclude ambiguous identical-semantics series and invalid or rejected/suspect results; optional accepted-only. Curves need at least two valid pairs before log filtering. Step order retained, gaps rendered as nulls, no interpolation or smoothing. Display-only unit conversions; canonical values and source cells retained. Compare curves with separate recorded conditions, not a scientific comparability claim. Select up to 24 visible curves; filter well/branch; color by curve/sample/well/branch, line/marker controls, log axes, zoom, PNG and detached window. Inspect paired/missing steps and condition metadata. Numeric property coloring, curve models, independent condition filters, larger server-side queries and explicit ambiguous-series resolution follow later. No migration, no data changes.

## Shared chart scales and marginal distributions
Crossplot and Curve Plot use explicit data-coordinate auto or manual X/Y bounds (in display units), validated independently, with per-axis auto reset. Column/axis property, display unit and log-mode changes reset the affected manual range. Browser wheel/inside zoom and zoom sliders/toolbox are removed from scatter, curves and distribution charts. Optional top X and right Y marginal histograms share the main axis coordinates and bounds (log-spaced bins on log axes), count only valid pairs within both bounds, and preserve the original measurement values. Enabled by default for Crossplot, optional for Curve Plot (counts experimental points, not independent samples). Bounds remain shared with detached chart windows. Crossplot selections clear on range changes; curves retain their sequence and are clipped at viewport boundaries. No database changes.

Log rendering uses an explicit log10 coordinate transform on numeric ECharts axes (raw values retained in tooltip dimensions, source rows and manual bounds). Axis labels convert coordinates back to original units; marginal bin edges use the same transform. This prevents small SI permeability ranges from collapsing due to renderer precision. Compact margins: 28px top histogram, 30px right histogram; toolbar toggles both, individual X/Y toggles remain in Axis scales. No data conversions or migrations.

## Public dataset snapshots (006)

Import can register an explicitly published scientific snapshot in the browser session
without signing in. Public and local sources appear together in Import and in
the object tree. Public records keep the identifiers used by the
existing scalar pairing and curve plot. Browser-session datasets are cleared on reload.

The anonymous Data API reads `public.geolab_public_dataset_pages`. Each snapshot
has an ordered page index per section, including an empty page for an empty section.
Only payloads referenced by the published catalog are visible. Application roles
have SELECT only, and the private scientific schema remains inaccessible to anon.
Apply migration 006 separately from a reviewed, release-specific publication script.
Removing the catalog entry also withdraws the public database pages.

### Native reader

Use `geolab.public_data` from Python to read one published release through the same
public views. Pass the configured HTTPS Supabase project URL and its publishable
key to `supabase_public_request`. Use `read_release_metadata(ref, request)` to inspect
the catalog provenance and applicable terms before retrieving measurements.

```python
from geolab.public_data import ReleaseRef, load_public_release, supabase_public_request

request = supabase_public_request(project_url, publishable_key)
ref = ReleaseRef(dataset_id, version)
snapshot = load_public_release(ref, request)
```

The snapshot contains catalog metadata and ordered tuples of records for samples,
experiments, results, conditions and fluids. The reader checks all five sections,
record counts and release identities before returning data. It preserves reported
values and provenance. `PublicReleaseUnavailable` covers a missing catalog entry or
snapshot. `InvalidPublicSnapshot` covers inconsistent responses and the 100,000-record
budget. `PublicRequestError` covers transport failures. See the
[Research example](../research/README.md#pinned-public-release) for replay commands.

## Описания публичных наборов (007)

Миграция 007 добавляет `public.geolab_public_dataset_profiles`: рассчитанный состав (`profile`)
и написанную человеком карточку (`card`) для каждой опубликованной версии. Анонимное чтение
разрешено, пока версия есть в каталоге. Клиентские роли не могут изменять таблицу.

Порядок публикации описания:

1. Опубликовать снимок по правилам миграции 006.
2. При необходимости добавить карточку в `datasets/cards/<dataset_id>/<version>.json`.
3. Задать `GEOLAB_SUPABASE_URL` и `GEOLAB_SUPABASE_PUBLISHABLE_KEY` и рассчитать состав по публичному снимку:

   ```sh
   uv run python -m geolab.dataset_profile <dataset_id> <version> --card datasets/cards/<dataset_id>/<version>.json --out profile.json
   ```

4. Проверить числа и текст. Затем повторить команду с `--sql --out profile.sql`: она запишет сценарий публикации.
5. Владелец применяет сценарий к размещённой базе. Повторное применение заменяет описание.

Ключ `--snapshot datasets/fixtures/synthetic-public-release.json` позволяет проверить команду без сети.
Без описания набор загружается как раньше. Чтобы убрать описание, удалите его строку.
