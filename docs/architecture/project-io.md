# Portable project IO

GeoLab Core owns the versioned `.geolab.duckdb` data contract. Research uses the native Python adapter. Studio uses the browser adapter in `apps/web/src/adapters/project`, which handles DuckDB-Wasm and OPFS independently of the interface. Studio owns the interpretation and restoration of its workspace payload.

## Version 1

The native and browser builds use the same [schema](../../src/geolab/project_io/v1.sql), [format metadata](../../src/geolab/project_io/v1.json) and [unit rules](../../src/geolab/units/units-v1.json). Existing Studio v1 exports retain their original format marker and table names.

| Table | Contents |
| --- | --- |
| `studio_project` | Format marker, schema version, one local or pinned public source, and the opaque Studio workspace payload. A native writer supplies a valid empty workspace. |
| `studio_rows` | Original source cells keyed by source-scoped ordinal. The source descriptor preserves column order, decimal convention and reported units. |
| `studio_values` | Typed values keyed by ordinal and field index. An explicit mapping records quantity, input and analysis units, and conversion version. Valid zero, missing data and invalid data have distinct representations. |
| `studio_observations` | Experiment, series, method, branch, acquisition step, conditions and replicate linked by source ordinal. |

Public references retain the exact dataset ID and release version. Core file operations keep data on-device. Studio can load the release using its existing explicit public-data action.

## Version 2

Studio saves the whole session as version 2: several sources, their corrections and every object of the tree. The [schema](../../src/geolab/project_io/v2.sql), [limits and table shapes](../../src/geolab/project_io/v2.json) are shared by both adapters. `session.py` and `session.ts` read the same [fixture](../../tests/fixtures/local_project_v2.json).

| Table | Contents |
| --- | --- |
| `studio_project` | Format marker and version. It keeps the shape of version 1, so an older reader reports an unsupported version. |
| `project_sources` | Local tables, pinned releases (`datasetId`, `version`) and well logs. The body describes the source and its corrections and holds no measurements. |
| `project_rows` | Original cells of local tables. |
| `project_patches` | Values of each correction with the original, the previous value and the unit. |
| `project_curves` | Curve samples in parts of up to 65,536. Position `-1` holds depth in metres, a missing sample is `NULL`. |
| `project_objects` | Subsets, categories, charts, own sets, screens, relations, image references, divisions of logs into beds with their readings (`layering`), the list of rocks (`rocks`), the depth match of a log file (`depth-match`), the list of horizons (`horizons`) and the tops in a log file (`stratigraphy`) as JSON. Core copies the kinds it does not know. |
| `project_assignments` | Records of the categories. |

A reader checks the version, table shapes and limits before the data come to memory. A reference to a missing object makes the file damaged, and nothing of it is opened. The borehole image itself stays outside: the project keeps its description and asks for the file again.

Studio counts objects of kinds that it does not know, shows the number after opening and names it again before saving, because saving would lose them.

A `layering` object keeps the inset, the read curves with their methods and the values chosen by hand. Values taken from samples are not stored, because they follow from the curves. A read curve, model or core dataset that is gone is not damage: its column stays and says so.

A shale volume, porosity or saturation model can name a division in the optional `beds` field of its settings. Its result then keeps `input.beds`: the identity of the division, the beds with their limits (m), the values of the read curves in units of the file and the rows that were set by hand. Without these fields the model reads the curves at every depth, as in earlier files. A division that is gone is not damage: the last result stays and is marked as outdated.

A `depth-match` object belongs to one log file, and a file has at most one. It keeps the reference curve, the sets of linked curves with their ties (`source` is the depth in the file, `depth` is the depth after matching, m) and the shifts of core by intervals of recovery. Depths after matching are not stored. Ties out of order, a curve in two sets and core intervals out of order are damage. A curve or a core dataset that is gone is not.

The `horizons` object keeps the list of horizons from young to old: identity, index, name, color, note and an optional `parent`, the identity of the horizon that holds it. Nested horizons follow their parent in the list. An unknown parent, a circle or a nested horizon away from its parent is damage. A `parent` needs version 3 of the file. An empty name belongs to a unit of the initial list and follows the language. A file without this object uses the initial list. A `stratigraphy` object belongs to one log file, and a file has at most one. It keeps the tops (`unit`, `depth` in metres on the scale of the file, `sure`) and the base of the lowest horizon or null. An unknown unit, two tops of one unit, two tops at one depth and a base above a top are damage. The order of ages is not checked, because an older unit can lie above a younger one.

Core reads version 2 and copies it. Writing version 2 from Python is not supported yet; `write_project` creates version 1.

```python
with open_project("session.geolab.duckdb") as project:
    for identifier, source in project.sources.items():
        print(source["kind"], identifier)
    rows = next(project.row_batches("core-table", corrected=True), [])
    project.export_copy("copy.geolab.duckdb")
```

## Native API

Install `geolab-core[project-io]` for a native Python caller, or use the locked [Research environment](../../research/README.md).

```python
from geolab.project_io import open_project

with open_project("studio.geolab.duckdb") as project:
    print(project.source)
    first_batch = next(project.row_batches(size=50), [])
    project.export_copy("research-copy.geolab.duckdb")
```

`value_batches()` exposes the mapped values and conversion statuses. `observation_batches()` exposes measurement identity and acquisition context. Use `write_project(destination, source, rows, observations=...)` to create a portable project from a source descriptor and ordered row iterables. See the [Research notebook](../../research/notebooks/local-project-exchange.ipynb) for an executable example.

`export_copy` preserves the checkpointed input, including settings understood by other modules. Both writers stage on the destination filesystem and publish the completed file. The default rejects an existing destination. Pass `overwrite=True` to replace it atomically on success. A file with an uncheckpointed write-ahead log must be checkpointed by its owner before exchange.

## Engine compatibility

The native adapter pins DuckDB `1.4.4` and creates files with the `v1.4.0` storage compatibility option. Studio uses DuckDB-Wasm `1.33.1-dev129.0` (DuckDB engine `v2.0.1`). The Studio schema version and DuckDB storage version are separate. Changes to either writer's engine or storage level require repeating the exchange tests.

Rollback to the previous Studio implementation preserves the version 1 tables and workspace representation. The Studio build at `4512668` opened a file created by the native adapter in Chromium and read the expected source ordinal `11`.

## Verification

The exchange checks created a project with native Core, opened and edited the workspace in Studio, and reopened Studio's export after Research read and re-exported it. They verified original cells, unit mappings, typed values, stable row IDs, the selected panel and filter, and an exact public release reference.

The large run exercised Studio → Research → Studio on Linux with Chromium `159.0.8154.6`. The original and re-exported databases each measured 4,324,864,000 bytes (4.03 GiB). Native Core read batches of 50 raw rows, typed values and observations in 56 ms and exported a copy in 1.02 s, with 145 MiB peak Python RSS. Both file transfers used chunks up to 8 MiB. The final Studio session restored the filter, histogram, ordered experimental curve and four expected crossplot pairs across methods and replicates.

To reproduce the browser exchange, set `GEOLAB_PROJECT_PYTHON` to the locked Research interpreter when running the Studio browser suite. Also set `GEOLAB_LARGE_PROJECT_FIXTURE` to the synthetic file described in [the Studio fixture instructions](studio-projects.md#reproduce-the-large-project-browser-check) to include the large exchange.

## Версия 3 и общий словарь величин

Версия 3 имеет те же таблицы, что и версия 2. Studio записывает её, когда у столбца или кривой объявлена величина или единица, которой программы версии 2 не знают, например плотность в таблице или проницаемость в LAS. Своя единица или своя система показа тоже требуют версии 3. Своя единица записана кодом вида `kgf/cm² = 98066.5 Pa`, отдельной записи для неё в проекте нет. Остальные проекты сохраняются версией 2. Решение принимает `sessionVersion` в [session.ts](../../src/geolab/project_io/session.ts), перечень единиц кривых версии 2 записан в `curveUnits` файла [v2.json](../../src/geolab/project_io/v2.json).

Studio и Core читают версии 1–3. Версия 1 по-прежнему пользуется [units-v1.json](../../src/geolab/units/units-v1.json), версии 2 и 3 — [dictionary-v1.json](../../src/geolab/units/dictionary-v1.json). Тест сверяет все прежние множители. Единица, которая не подходит величине, останавливает чтение.

Своя величина тоже требует версии 3. Её размерность и встроенная основа записаны в идентификаторе, поэтому значения читаются без набора. Имена и группы использованных своих величин лежат в объекте вида `dictionary`, в Python их возвращает `SessionReader.own_quantities()`. Величина без записи в этом объекте не мешает открыть файл. Мнемоники и название набора в проект не входят. У породы в объекте `rocks` может быть необязательный `code`, версию файла он не меняет: прежняя программа откроет проект без кодов.
