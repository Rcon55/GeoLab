# Импорт и анализ локальных данных

Текущее устройство описано в разделах [Экран импорта](#экран-импорта) и [Выборки и сравнение](#выборки-и-сравнение-в-рабочей-области). Записи First, Second и Third slice ниже сохраняют историю разработки, упомянутая в них страница Data Explorer удалена.

## First slice

Local UTF-8 CSV/TSV with explicit separator and decimal convention. Limit 5 MiB, 50,000 data rows, 200 columns, one million cells. Blank physical lines skipped; ragged records, invalid quotes and duplicate/blank headers rejected. Empty strings count as missing; no automatic unit inference or interpretation of text sentinels. Preview first 20 rows, full numeric count/min/mean/max and crossplot of finite paired values; optional positive-only log axes; initial SVG implementation has been superseded by the ECharts adapter, which renders all valid pairs within current file limits.

Numeric subset preparation: explicitly map columns to allow-listed quantities, explicitly choose source units (no preselected unit), convert to SI/fraction, validate range, preserve missing values and optionally replace sample labels with per-export sequential IDs. The resulting local CSV contains no source names or text labels, but exact values and grouping may identify a source. Not a full anonymization, not a complete canonical dataset, not permission to redistribute. No upload or persistent storage. No real files stored; the demo is synthetic.

Follow-up: XLSX (sheet selection, no formula execution), histogram/quantiles, full experiment metadata and provenance, larger files/workers, review disclosure and rights. Before enabling contributions, implement separate consent, rights review and staging per data-contributions.md. Browser UI smoke testing and dependency locking remain foundation tasks.

Browser regression coverage: Chromium checks local file import, statistics, positive-only crossplot, explicit units, reviewed CSV download, blocked outbound requests during Data Explorer use, and actual Pyodide execution. Run npm --prefix apps/web run build, install Chromium with Playwright, then npm --prefix apps/web run test:browser. The Python smoke test depends on the pinned public Pyodide CDN; do not infer a production network guarantee from a local CI run.

Second slice: XLSX via read-excel-file 9.3.25, local sheet and header row selection, no formula evaluation (cached values may be stale), numeric cells normalized to decimal dot. Bounds checked after workbook parsing; compressed input cap 5 MiB does not guarantee safe decompressed size, use trusted files only. Histograms use equal-width bins, type-7 quantiles (P05/P25/P50/P75/P95). Workbook browser fixture coverage pending.

Third slice: ECharts charts with zoom, PNG export, axis options and local brush. No linked selection or performance benchmarks yet.

## Экран импорта

`/import` читает один файл CSV, TSV или XLSX на устройстве пользователя. Кодировку, разделитель и дробный знак определяет Core (`src/geolab/table_import`). Если у файла несколько допустимых прочтений, экран показывает их на значениях файла и ждёт выбора. Смена формата или листа создаёт новую ревизию черновика из тех же байтов.

Над каждым столбцом показаны заголовок, величина, единица и сводка значений. Величина и единица могут быть предложены по заголовку из словаря `src/geolab/units/dictionary-v1.json`. Подсказка помечена «из заголовка» и становится объявленной единицей только после подтверждения. Величина без единицы блокирует подтверждение. Значения не меняются.

До подтверждения экран показывает число точек будущего графика и причины исключения строк. Подсчёт выполняет `queryCrossplot`, тот же код, что и в рабочей области. Оси первого графика выбирает `visualization/firstChart.ts`: пористость по X и абсолютная проницаемость по Y с логарифмической шкалой, иначе первые два столбца с объявленными величинами. Если таких столбцов меньше двух, рабочая область предлагает выбрать оси.

Подготовка числовой выборки открывается из действий добавленного набора.

## Выборки и сравнение в рабочей области

Рабочая область — единственное место анализа наборов. Страница «Анализ данных» удалена, адреса `/explorer` и `/#explorer` открывают `/workspace`.

Выборка (`apps/web/src/subsets.ts`) хранит условия, а не строки. Поле локальной таблицы адресуется по `FieldRef`. Поле опубликованного набора или выпуска базы задаёт признак образца (`sample:`) или группу измерений (`group:`). Поэтому состав не зависит от осей графика и пересчитывается после исправления ячейки. У опубликованных данных строкой считается образец. Если у него несколько значений одной группы, условие по ней не выполняется. Число таких образцов показано отдельно, значения не усредняются.

Сравнение (`apps/web/src/comparison.ts`) собирает ряды в одну таблицу по величинам осей. Единственное поле нужной величины выбирается само, из нескольких выбирает человек. Необъявленная величина не сравнивается. Каждая точка сохраняет источник и идентификатор записи. Общая величина не означает, что методы сопоставимы, поэтому у ряда указаны источник, поле и для опубликованных данных метод.

Система единиц рабочей области задаёт единицы осей и столбцов с объявленной величиной. Единица, выбранная на оси, важнее. Условия выборок записаны в исходных единицах.

Выборки, ряды и загруженные выпуски живут в памяти вкладки браузера. Удаление источника и выход из базы удаляют связанные выборки и ряды.

Результаты проверки: [unify-analysis-workspace-verification.md](../development/unify-analysis-workspace-verification.md).
