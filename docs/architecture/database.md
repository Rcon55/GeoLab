# GeoLab research database: architecture, standards and evolution

Status: implemented schema snapshot inspected 2026-12-12; roadmap items are proposals, not completed features. Scope: independent pre-alpha research, not certified operational software. This document describes the deployed PostgreSQL/Supabase schema, The repository now contains baseline migrations 001–005 and SQL tests; equivalence to the deployed database has not been independently verified. See [database operations and migration instructions](../../database/README.md) and the current [scientific contract 0.2](../science/petrophysics-data-contract.md).

## Purpose and design philosophy

GeoLab is an experimental knowledge base for rock physics, not a general petroleum master-data platform. Store primary observations and their physical context independently of equations, then construct reproducible datasets for capillary curves, permeability, electrical properties and joint petrophysical models. A sample is not a single row of immutable porosity, permeability and saturation values: measured properties depend on method, fluid, pressure, temperature, direction, history and preparation. Do not make Leverett J, Archie parameters or other derived quantities mandatory input data. Retain them as reproducible outputs with assumptions and provenance. A unified schema enables, but does not prove the existence or accuracy of, a unified predictive model.

## Industry references and our departures

These are design references, not certifications or literal schema implementations. No formal field-level conformance assessment has been performed.

| Reference | Purpose and adopted principles | GeoLab difference / gap | Priority |
|---|---|---|---|
| [PPDM 3.9](https://ppdm.org/ppdm/PPDM/IEDS/PPDM_Data_Model/PPDM_3_9_Data_Model/PPDM/PPDM_3.9_Data_Model.aspx) ([Samples and Sample Analysis](https://ppdm.org/ppdm/PPDM/PDC/DM39-005_PPDM_3_9_Samples_and_Sample_Analysis.aspx)) | Petroleum relational model; distinguish physical samples, sample preparation, analyses, source and quality; use stable IDs and reference vocabularies. | Compact research schema, not enterprise-wide PPDM; field/well references are currently strings, not normalized master objects. Future explicit crosswalk. | High |
| [OSDU Data Platform](https://osdu.pages.opengroup.org/) | Vendor-neutral industry data platform; master/reference/work-product data, metadata, versioning, provenance and rights. Relevant sample/rock sample analysis concepts. | PostgreSQL relational research core rather than OSDU services and record schemas; no OSDU API, entitlement or ingestion compatibility claimed. Implement adapter only with a target use case. | High |
| [ISO 19156:2023](https://www.iso.org/standard/82463.html) / [OGC OMS 20-082r4](https://docs.ogc.org/as/20-082r4/20-082r4.html) | Conceptual model for observations, measurements and samples: feature of interest, observed property, procedure, result, time, sampling relations. | Main semantic reference. GeoLab specializes in scalar experimental series, synchronized steps, replicates and fluid/condition contexts. SQL structure is ours; support for general feature types, all result types and formal OMS exchange is incomplete. | Critical |
| [Energistics UOM](https://energistics.org/energistics-unit-of-measure-standard) | Quantity/unit dictionary and conversion rules. Preserve physical meaning, source units and explicit conversions. | Local canonical unit strings and property/condition dictionaries already exist, but are NOT a verified Energistics vocabulary or conversion engine. Pin a dictionary release, map each quantity and unit, test conversions and retain original notation. | Critical |
| [RESQML](https://energistics.org/resqml-developers-users) | Exchange of reservoir representations, grids, surfaces, faults, properties and interpretations. | GeoLab stores experiments, not reservoir grids. Future import/export adapter for computed properties and geometry; verify supported RESQML versions in the target Petrel installation. No interoperability claimed yet. | Later |
| API RP 40 (1998), [status reference](https://shop.standards.ie/en-ie/standards/api-40-1998-96216_saig_api_api_201334/) | Historical recommended practices for core analysis: sampling, preparation, porosity, permeability, saturation, measurement context and QC. | Methodology source, not a database specification. Withdrawn; do not present as a current compliance requirement. Record method/protocol versions and review newer SCA guidance, laboratory procedures and applicable local standards. | Medium |

Additional references for future assessment: WITSML (well trajectories/logs), PRODML (production), ISO 19111 (coordinate reference systems), ISO/IEC 17025 (laboratory competence and measurement traceability), [W3C PROV](https://www.w3.org/TR/prov-overview/) (derivation and processing lineage), [IGSN](https://www.igsn.org/) (persistent physical sample identifiers). None is implemented as a full standard.

### Conceptual OMS crosswalk

| OMS concept | Current GeoLab representation | Gap |
|---|---|---|
| Feature of interest / material sample | samples; parent_sample_id | No generalized feature graph or global sample registry |
| Ultimate feature of interest | field_id, well_id, depth_m, depth_reference on samples | No normalized well/interval/CRS model |
| Observed property | property_kinds, measurement_series.property_code | No external semantic IDs |
| Procedure | measurement_methods, series.method_code, experiments.protocol_reference and instrument metadata | No versioned protocol/instrument registry |
| Observation / result | measurements joined to series, steps and experiments in observations | Specialized scalar result; no formal OMS serialization |
| Phenomenon time | measurement_steps.observed_at / elapsed_seconds | Distinct result time and validity time not modeled explicitly |
| Observation context | condition_sets, conditions, condition_fluids | Explicit fluid roles, pressure conventions; project-specific mapping |
| Result quality | uncertainty, uncertainty_kind, quality_flag | No full uncertainty budget or calibration history |

## Implemented physical schema

PostgreSQL in Supabase; scientific tables in schema `geolab`. 14 base tables and one analytical view. IDs are textual and scoped to dataset release; do not join on sample_id, series_id or experiment_id alone. The following abbreviated notation uses D = dataset_id, V = version, E = experiment_id, S = series_id, T = step_id, C = condition_set_id.

| Table | Primary key | Meaning / major fields |
|---|---|---|
| datasets | D | Dataset title, publisher, source URL, DOI, created_at |
| releases | D,V | Version, status, license, attribution, rights review, redistribution/training permissions, transform version |
| source_files | D,V,file_id | Original name, URL, SHA-256, size, retrieval time, object key, file-level rights |
| samples | D,V,sample_id | Physical sample, optional parent sample, original label/type, field/well/depth/lithology, source locator and origin |
| experiments | D,V,E | FK to sample; analysis type, laboratory, instrument identifiers, protocol, time, preparation, origin and provenance |
| property_kinds | code | Label, canonical unit, min/max, phase requirement |
| measurement_methods | code | Label and reference URL |
| measurement_series | D,V,E,S | Property, canonical unit, method, phase, saturation/porosity basis, direction, constituent, pressure phases/convention |
| measurement_steps | D,V,E,T | Ordered experimental state, step index, cycle, drainage/imbibition branch, time, default condition set |
| measurements | D,V,E,S,T,replicate_index | Scalar value, uncertainty/type, optional condition override, origin, QC, original value/unit, source locator, processing reference |
| condition_sets | D,V,E,C | Named set of experimental conditions |
| condition_kinds | code | Canonical unit and optional bounds |
| condition_fluids | D,V,E,C,fluid_id | Phase, name, wetting role, composition notes |
| conditions | D,V,E,C,condition_id | Condition kind/value/unit, pressure reference, one or two fluid IDs, original value/unit, provenance |

### Relationships

```mermaid
erDiagram
    DATASETS ||--o{ RELEASES : versions
    RELEASES ||--o{ SOURCE_FILES : contains
    RELEASES ||--o{ SAMPLES : contains
    SAMPLES o|--o{ SAMPLES : parent
    SAMPLES ||--o{ EXPERIMENTS : studied_in
    EXPERIMENTS ||--o{ MEASUREMENT_SERIES : defines
    EXPERIMENTS ||--o{ MEASUREMENT_STEPS : orders
    MEASUREMENT_SERIES ||--o{ MEASUREMENTS : values
    MEASUREMENT_STEPS ||--o{ MEASUREMENTS : synchronizes
    PROPERTY_KINDS ||--o{ MEASUREMENT_SERIES : describes
    MEASUREMENT_METHODS ||--o{ MEASUREMENT_SERIES : procedure
    EXPERIMENTS ||--o{ CONDITION_SETS : context
    CONDITION_SETS o|--o{ MEASUREMENT_STEPS : default
    CONDITION_SETS o|--o{ MEASUREMENTS : override
    CONDITION_SETS ||--o{ CONDITION_FLUIDS : contains
    CONDITION_SETS ||--o{ CONDITIONS : contains
    CONDITION_KINDS ||--o{ CONDITIONS : describes
```

Diagram omits source-file FKs and optional primary/secondary fluid references for readability. Each experiment has parallel series and steps, not steps nested under series. Their intersection plus replicate index identifies an individual measurement. This enables synchronous Pc, saturation and resistivity measured at one step without assuming that every series has a value at every step.

### Units and measurement semantics

Current property dictionary: absolute/apparent/effective permeability (m2), porosity and saturation (1), relative permeability (1), capillary pressure (Pa), electrical resistivity (ohm.m), formation factor and resistivity index (1), grain/bulk density (kg/m3), bulk/pore volume (m3), mineral mass fraction (1), NMR T2 (s) and amplitude (1). Distinguish NMR normalized amplitude from arbitrary instrument counts before import.

Current condition dictionary: confining, pore, inlet, outlet and differential pressure plus effective stress (Pa); temperature (K), contact angle (deg), interfacial tension (N/m), fluid density (kg/m3), viscosity (Pa.s), salinity mass fraction (1), flow rate (m3/s), electrical frequency (Hz). Unit strings are local identifiers, not proof of Energistics compatibility. Physical dimension alone is insufficient to identify a quantity.

For normalized capillary pressure use Pc = P_nonwetting − P_wetting; preserve source conventions and phase order. Do not globally require positive Pc. Mercury saturation is not water saturation; conversion requires an explicit physical model. Keep total/effective saturation and porosity bases distinct. Missing is not zero. Distinguish unknown from not applicable; do not infer units or experimental conditions.

### Example (synthetic)

One sample has two independent experiments: a gas permeability measurement and a capillary/electrical experiment. In the latter, three series (Pc in Pa, water saturation as fraction, resistivity in ohm.m) share step IDs. A step may have a temperature and fluid-pair condition set; a particular measurement may override that set. A replicate adds another value at the same series/step. Retrieve the curve by joining on D,V,E,T, matching phase, basis, direction and method; never pair values from unrelated experiments merely because they share a sample ID. Reconcile replicates explicitly before pivoting. Store calculated J or fitted Sw separately from the measured values.

### Analytical and application interfaces

`geolab.observations` joins measurements, series, steps and experiments. It exposes sample ID, measurement identity, property/method/unit, phase/basis/direction, branch/cycle/time, uncertainty, QC, original value/unit and provenance. Effective condition set is COALESCE(measurements.condition_set_id, measurement_steps.condition_set_id); conditions and fluids must be joined separately. This is not a pre-pivoted ML matrix.

Existing public-schema interface:
- `geolab_browser_releases`: dataset/release metadata and sample/result counts.
- `geolab_browser_samples`, `geolab_browser_experiments`, `geolab_browser_results`, `geolab_browser_conditions`, `geolab_browser_fluids`, `geolab_browser_sources`: read projections for approved administrators. Studio no longer reads them.
- `geolab_admins`: administrative membership; `geolab_intake`, `geolab_intake_files`: intake and file registration; `geolab_published_catalog`: separate publicly readable published catalog.

RLS is enabled on the 14 scientific tables. Browser read policies observed on eleven core tables require authenticated admin membership; intake read/insert policies require both ownership and admin membership. Public catalog SELECT policy permits anon/authenticated. The public schema name does not mean all views or tables are public. Migration 005 defines security-invoker browser views and role grants; hosted equivalence, storage policies and negative role tests require separate verification. Do not expose service credentials to browser. No operational security certification is implied.

### Integrity and lifecycle

Composite FKs enforce release/experiment scoping; step index unique per experiment. Series and condition kinds constrain units through composite FKs. Constraints enforce explicit saturation/porosity basis, capillary pressure phase pair/convention, constituent for mineral mass fraction, positive absolute temperature, nonnegative absolute pressure and uncertainty, consistent uncertainty type, and provenance for non-synthetic samples/experiments/conditions/measurements. Validation/protection triggers exist on conditions, series and measurements; their complete edge-case behavior needs tests. Origins are measured, calculated, synthetic; QC flags unreviewed, accepted, suspect, rejected. Releases use staging, validated, published. Published status requires approved rights, redistribution permission, license URL/ID, attribution, review timestamp/notes and transform version. File-specific clearance and actual public release must also be verified. Commercial training permission is separate. Follow [data policy](../../DATA_POLICY.md).

Studio removed Database Browser, Data Manager and Query Builder with their sign-in (`introduce-object-panel`). Curve Plot and shared chart scales/marginal distributions remain in Workspace and work on local tables, projects and public datasets. These do not constitute a model fit, automatic scientific comparability claim or public data publication.

## Gap analysis and proposed development sequence

Priorities are recommendations for review, not approved sprint commitments. Do not migrate the live database just to make the documentation match a proposal.

| Phase | Work | Exit / evidence |
|---|---|---|
| P0 — Reproducibility and security | Reconcile existing version-controlled migrations 001–005, dictionary seeds and hosted migration history; document any drift. Verify existing SQL tests on a clean database, constraints/triggers, privileges, RLS and storage, view invoker settings, release gates, restore/backup. | Clean recreation and read/write/denial tests; no secret or restricted data in Git. |
| P1 — Semantic interoperability | Pin Energistics UOM version; map units with conversion direction, affine temperature transforms and precision; map properties, conditions, methods to external codes. Explicit missing/censored values, detection limits, uncertainty coverage factor, method and protocol revisions. | Round-trip raw-to-normalized tests (mD/m2, psi/Pa, percent/fraction, Celsius/K, ohm.m); documented unmapped codes; no guessing. |
| P2 — Intake and quality | Rights review before publication, immutable raw inputs where permitted, mapping previews, duplicate detection, transactional import, QC report with warnings/errors; L0 catalog → L1 raw → L2 standardized → L3 validated; immutable release snapshots and reversible lineage. | Reimport is idempotent, every result traceable to source or calculation; test synthetic fixtures and authorized openly licensed datasets. |
| P3 — Capillary Lab and analysis | Extend the Workspace Curve Plot (explicit series/step/replicate pairing) with scientific comparability checks, filters and modeling; baseline Leverett J, piecewise J, Brooks–Corey, van Genuchten and direct Sw models. Export versioned analysis-ready Parquet/CSV. | Reproduce fit from dataset release + code version + parameters; compare error, bias and physically valid range on held-out samples/wells/fields. |
| P4 — Multivariate rock physics | Repeated porosity/permeability under stress, electrical properties, XRD/clay, NMR, relative permeability and SCAL; measurement co-registration, uncertainty, rock typing; model registry, model runs and links from derived results to exact inputs. | Validate coverage and identifiability; grouped external validation; report uncertainty and out-of-domain behavior; compare against simple baselines. |
| P5 — Geological integration | Normalized field/well/borehole/core intervals, stratigraphy, CRS and MD/TVD datum, sample geometry/orientation and external IDs (IGSN when applicable); WITSML/LAS and RESQML adapters; Petrel exchange tests. | Round-trip test on authorized target data without loss of units, coordinates or provenance. |
| P6 — Reservoir analysis | Explore material balance, CRM, simplified flow and surrogate models, spatial analysis; keep large grids/logs/CT images in suitable array/object formats with metadata/checksums rather than scalar rows. | Benchmark against analytical solutions and trusted simulation data; demonstrate limits and uncertainty; no operational replacement claim without validation. |

### Modeling requirements

A single multivariate model is a research hypothesis: for example k = f(effective stress, temperature, saturation, fluid, lithology, direction), and Sw = g(Pc, porosity, permeability, mineralogy, electrical properties, fluid and history). Separate measured variables, targets and derived quantities; prevent leakage from derived J or resistivity-related features when they use the target. Split by physical sample (including related plugs/replicates), well or field, never random curve points. Fit transforms on training only; compare baseline models using curve/sample-level metrics; account for missingness, method-dependent bias, data coverage and uncertainty. Do not interpret correlation as causal physics. Store model code version, dataset release, split definition, features, assumptions and metrics as future provenance entities. Avoid coupling Python numerical core to database or UI.

### Important open questions

- Are deployed migrations sufficient to reconstruct all existing scientific tables, triggers, grants and reference seeds? The hosted migration history inspected lists admin intake and database browser. Git now contains migrations 001–005 and SQL tests; reconcile hosted DDL, grants and seeds with that baseline rather than recreating it blindly.
- Are published releases immutable and are file-level rights enforced at publication? Verify rather than assume.
- Should stable physical sample identity survive across release versions and different datasets? Design external identifiers and deduplication without collapsing distinct samples.
- How should multidimensional tensor properties, distributions, images and NMR spectra be represented without misusing scalar tables?
- Which specific external standards versions and Petrel interfaces are needed by actual users? Build tested adapters rather than replacing the research core.

Inspection basis: read-only metadata queries against deployed schema (tables, keys, constraints, trigger names, view definitions, reference codes, RLS policies and migration list), 2026-12-12. No raw dataset records, user IDs, credentials, object keys or private project identifiers are included. No schema changes or migration/role test execution performed during this documentation inspection. Repository SQL tests exist; their hosted applicability and execution results are separate. Standards references establish semantic direction, not audited conformance.
