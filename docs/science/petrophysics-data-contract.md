# Petrophysics data contract — draft 0.2 (observation model)

For the deployed relational schema, standards crosswalk, current limitations and proposed development sequence, see [research database architecture](../architecture/database.md). This contract remains the scientific semantic reference; operational migration instructions are in [database README](../../database/README.md).

Design references (conceptual alignment, not certified compliance):
- PPDM 3.9 Samples and Sample Analysis: https://ppdm.org/ppdm/PPDM/PDC/DM39-005_PPDM_3_9_Samples_and_Sample_Analysis.aspx
- OSDU Sample / RockSampleAnalysis / SampleAnalysisType and measurement method reference lists: https://community.opengroup.org/osdu/data/data-definitions
- ISO 19156:2023 / OGC OMS: https://docs.ogc.org/as/20-082r4/20-082r4.html
- Energistics UOM: https://energistics.org/energistics-unit-of-measure-standard
- RESQML property kinds: https://docs.energistics.org/RESQML/RESQML_TOPICS/RESQML-500-120-0-R-sv2010.html
- API RP 40 (historical laboratory practice reference, not a database schema); verify applicable edition and method.

## Identity and context
datasets -> releases -> source_files. All scientific keys include dataset_id + version. samples describes physical specimen and reported geological context: parent_sample_id, original label, sample type, well/field, depth reference, descriptive lithology. Multiple laboratory runs on one sample are independent. Experiments are runs for a single specimen: analysis family, lab/instrument, date/time, protocol, sample preparation. Batch / multiple specimens per experiment and sample lineage across releases need future design. Sample lithology/depth are reported context, not canonical measured properties.

## Observation model
experiments -> measurement_series (property, method, canonical unit, qualifiers) and measurement_steps (ordered acquisition state, cycle, branch, time). measurements is a numeric result at series + step + replicate; one result can override its step's complete condition set. Single scalar tests use one step. Multiple methods/repeats/conditions coexist; no default porosity or permeability. No automatic pairing or average of repeats. Preserve absence as no observation; unknown metadata remains null or explicit unknown. Missing/censored values, categorical observations, arrays, detection limits and computed lineage need extensions before corresponding ingestion. Source file and exact locator plus original value/unit are required for imported non-synthetic measurements and conditions. Uncertainty kind required with uncertainty; coverage factor/intervals not yet modeled.

## Qualifiers
Porosity total/effective/connected/unknown; permeability absolute/apparent/effective/relative, direction, method (including corrected estimates), fluid phase for effective/relative. Saturation explicitly labels water/oil/gas/mercury/supercritical/other/unknown and total/effective/unknown basis. Phase unknown is staging-only for phase-specific science, not interpreted as water. No generic sum-to-one constraint: completeness, common denominator, simultaneous measurements and compatible phases must be established. Relative permeability above one flagged for review, not universally clipped. Pc is signed with two phase identifiers and convention; unknown convention/phase blocks saturation-height use. MICP is not Sw. A source reported with reversed convention must retain original value/unit and explicit transform reference. Local codes and SI units are not yet a full Energistics/OSDU mapping.

## Conditions
condition_sets are reusable within one experiment; conditions typed by physical property and canonical unit, with original values/units, pressure reference (absolute/gauge/differential/unknown), optional fluid IDs, and provenance. condition_fluids records phase, identity/composition notes, wetting role. Each step links a condition set; each measurement can link a complete alternative set (no implicit inheritance). Unknown conditions must not become ambient or zero. Conditions are not a fixed temperature/pressure column in experiment metadata. IFT/contact angle require fluid pair and angle convention for scientific use; latter convention still needs modeling. Support multi-phase by explicit fluid records, not one global pair.

## Query and modeling
observations view exposes long rows and effective condition set ID. Curve builder pairs explicitly selected series by experiment, step and compatible conditions; replicate pairing must be reviewed. Wide crossplot table is a derived view with explicit method, condition, basis and repeat policy (not a storage schema). Do not randomly split points from one sample across train/test; group by sample/well/field as appropriate. No publication until file-level licensing and data validation gates implemented. No claim of full industry conformity. PostgreSQL migration 002 refuses if legacy sample/run/curve tables contain data; preserve 001 as history. Fresh installs run both in order. Existing nonempty databases require a reviewed lossless migration.

## Подсказки величин и единиц по заголовкам

При импорте таблицы Core предлагает величину и единицу по словарю `src/geolab/units/dictionary-v1.json` (`geolab-dictionary-v1`). Правила одинаковы в `geolab.table_import` и `table_import.ts`, общие примеры находятся в `tests/fixtures/table_import.json`.

- Название сравнивается целиком, без учёта регистра и пунктуации. Короткие обозначения из списка `symbols`, например `k`, `Кп` или `Sw`, учитываются только вместе с подходящей единицей.
- Единица читается в скобках, после последней запятой или в конце заголовка: `Porosity (%)`, `Глубина, м`, `Kg_mD`. Написания сравниваются с учётом регистра.
- `MD`, `mPa` и `mpa` неоднозначны, поэтому единица остаётся пустой. Столбец `MD` и насыщенность ртутью величину не получают.
- Проницаемость по газу и по Клинкенбергу сопоставляется с величиной «абсолютная проницаемость» для единиц и проверки знака. Исходный заголовок сохраняется.
- Значения столбца в выборе не участвуют. Подсказка становится объявленной единицей только после подтверждения пользователя.
