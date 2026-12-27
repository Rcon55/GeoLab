# Local Data Explorer — first slice

The current import screen is described in [Экран импорта](#экран-импорта). The slices below record how it developed.

Local UTF-8 CSV/TSV with explicit separator and decimal convention. Limit 5 MiB, 50,000 data rows, 200 columns, one million cells. Blank physical lines skipped; ragged records, invalid quotes and duplicate/blank headers rejected. Empty strings count as missing; no automatic unit inference or interpretation of text sentinels. Preview first 20 rows, full numeric count/min/mean/max and crossplot of finite paired values; optional positive-only log axes; initial SVG implementation has been superseded by the ECharts adapter, which renders all valid pairs within current file limits.

Numeric subset preparation: explicitly map columns to allow-listed quantities, explicitly choose source units (no preselected unit), convert to SI/fraction, validate range, preserve missing values and optionally replace sample labels with per-export sequential IDs. The resulting local CSV contains no source names or text labels, but exact values and grouping may identify a source. Not a full anonymization, not a complete canonical dataset, not permission to redistribute. No upload or persistent storage. No real files stored; the demo is synthetic.

Follow-up: XLSX (sheet selection, no formula execution), histogram/quantiles, full experiment metadata and provenance, larger files/workers, review disclosure and rights. Before enabling contributions, implement separate consent, rights review and staging per data-contributions.md. Browser UI smoke testing and dependency locking remain foundation tasks.

Browser regression coverage: Chromium checks local file import, statistics, positive-only crossplot, explicit units, reviewed CSV download, blocked outbound requests during Data Explorer use, and actual Pyodide execution. Run npm --prefix apps/web run build, install Chromium with Playwright, then npm --prefix apps/web run test:browser. The Python smoke test depends on the pinned public Pyodide CDN; do not infer a production network guarantee from a local CI run.

Second slice: XLSX via read-excel-file 9.3.25, local sheet and header row selection, no formula evaluation (cached values may be stale), numeric cells normalized to decimal dot. Bounds checked after workbook parsing; compressed input cap 5 MiB does not guarantee safe decompressed size, use trusted files only. Histograms use equal-width bins, type-7 quantiles (P05/P25/P50/P75/P95). Workbook browser fixture coverage pending.

Third slice: ECharts charts with zoom, PNG export, axis options and local brush. No linked selection or performance benchmarks yet.

## Экран импорта

`/import` читает один файл CSV, TSV или XLSX на устройстве пользователя. Кодировку, разделитель и дробный знак определяет Core (`src/geolab/table_import`). Если у файла несколько допустимых прочтений, экран показывает их на значениях файла и ждёт выбора. Смена формата или листа создаёт новую ревизию черновика из тех же байтов.

Над каждым столбцом показаны заголовок, величина, единица и сводка значений. Величина и единица могут быть предложены по заголовку из словаря `src/geolab/units/headers-v1.json`. Подсказка помечена «из заголовка» и становится объявленной единицей только после подтверждения. Величина без единицы блокирует подтверждение. Значения не меняются.

До подтверждения экран показывает число точек будущего графика и причины исключения строк. Подсчёт выполняет `queryCrossplot`, тот же код, что и в рабочей области. Оси первого графика выбирает `visualization/firstChart.ts`: пористость по X и абсолютная проницаемость по Y с логарифмической шкалой, иначе первые два столбца с объявленными величинами. Если таких столбцов меньше двух, рабочая область предлагает выбрать оси.

Подготовка числовой выборки открывается из действий добавленного набора.

## Selection workspace

Use Import to preview a local table and add it to available data. The registry is shared across modules for the active browser session. Data Explorer lists imported tables and authorized scientific releases. Release records are loaded on demand with the existing bounded read-only query. Public source catalog entries describe datasets and may lack readable measurements.

A selection combines conditions with AND. A category condition matches any selected value. Numeric limits use the source decimal convention and units with explicit inclusion of range boundaries. Blank and whitespace-only cells are considered empty. Chart brushing applies to the current filtered result and resets when conditions change.

Declare local quantities and original units in Import. Mapped values are represented internally in canonical units. Choose shared axis quantities and compatible columns in Explorer. SI, Metric oilfield and US oilfield provide display defaults for axes and mapped source tables. A crossplot axis override also applies to the linked projected values and histograms. Changing display units leaves filter membership and source values intact. Release axes use the selected scalar measurement groups and their declared units. Only unambiguous pairs within a release produce points. The overlay table retains its source and record identities. All files and selection state are kept in memory for the active session.

## Выборки и сравнение в рабочей области

Рабочая область выполняет те же задачи, что и страница `/explorer`. Страница остаётся до отдельного изменения, которое её удалит.

Выборка (`apps/web/src/subsets.ts`) хранит условия, а не строки. Поле локальной таблицы адресуется по `FieldRef`. Поле опубликованного набора или выпуска базы задаёт признак образца (`sample:`) или группу измерений (`group:`). Поэтому состав не зависит от осей графика и пересчитывается после исправления ячейки. У опубликованных данных строкой считается образец. Если у него несколько значений одной группы, условие по ней не выполняется. Число таких образцов показано отдельно, значения не усредняются.

Сравнение (`apps/web/src/comparison.ts`) собирает ряды в одну таблицу по величинам осей. Единственное поле нужной величины выбирается само, из нескольких выбирает человек. Необъявленная величина не сравнивается. Каждая точка сохраняет источник и идентификатор записи. Общая величина не означает, что методы сопоставимы, поэтому у ряда указаны источник, поле и для опубликованных данных метод.

Система единиц рабочей области задаёт единицы осей и столбцов с объявленной величиной. Единица, выбранная на оси, важнее. Условия выборок записаны в исходных единицах.

Выборки, ряды и загруженные выпуски живут в памяти вкладки браузера. Удаление источника и выход из базы удаляют связанные выборки и ряды.

Результаты проверки: [unify-analysis-workspace-verification.md](../development/unify-analysis-workspace-verification.md).
