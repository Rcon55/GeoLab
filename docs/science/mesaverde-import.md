# Mesaverde reference dataset: offline extraction

Source: Kansas Geological Survey, US DOE DE-FC26-05NT42660. Official landing page: https://www.kgs.ku.edu/mesaverde/datalist.html. Verify file-specific rights and attribution before publishing. Do not put original or extracted data in Git. This is an extraction/review adapter, not a database importer.

Run from the repository root with Python 3.11+:
```sh
uv run --extra mesaverde-xls python -m geolab.ingest.mesaverde data/raw/mesaverde/US_DOE_FC-FC26-05NT42660_SUMMARY_PETROPHYSICAL_DATA.xlsx --detail-xls data/raw/mesaverde/US_DOE_DE-FC26-05NT42660_APPENDIX_4_CAPILLARY_PRESSURE_DATA.xls --out data/standardized/mesaverde-review-02
```

No network, credentials or DB writes during extraction. Output directory must not already exist. Reads only Appendix 1 and the eight defined blocks of Appendix 4 in the summary XLSX. Checks specific headers and units, retains source row/cell, reported values and SI candidates, identifies blanks and ambiguous sample keys. The summary extraction is independent of the detail extraction described below. No automatic joining, deduplication, averaging, phase assignment or publishing. No claim that a row is an independent sample. Appendix 4 contains cumulative wetting-phase saturation and mercury injection pressure: wetting phase is deliberately unknown in staging; never call these measured water saturation. Reported psia converted as pressure magnitude; signed physical convention and derivation still need review. Derived gas-water height and pore entry diameter not imported. Cyclic blocks retain cycle and branch. Missing pressure remains null. Review the source report before assigning measurement method/origin, conditions or normalized database property codes; Klinkenberg b and routine gas permeability are distinct source properties, not yet canonical schema mappings.

Local run on provided files: 2,126 Appendix 1 rows; 2,106 candidate identities, 10 duplicate-key rows, 10 missing identities. 10,402 scalar values. 376 Appendix 4 series and 11,489 points; 182 series have a unique exact composite-key candidate, 194 unresolved. All results require review, even exact candidates. This baseline applies to the summary extraction. Counts reflect the submitted files only; eight curve blocks include repeat cycles and are not counts of independent experiments. JSONL files are local staging, not approved datasets. Synthetic unit tests use no source data.

## Paired workbook staging 0.2

Use the optional BIFF reader for the detailed workbook. Use the command above with a new output directory. Omit `--detail-xls` to extract the summary with no additional dependencies.

- `detail_series.jsonl` holds sample labels, the well index locator, test condition,
  source table block, and Appendix 1 candidate row identifiers. Blocks on cyclic test
  sheets remain separate and retain their source order.
- `detail_points.jsonl` holds cached Excel values for the primary and secondary pressure
  and cumulative wetting-phase saturation with source cells. Blank coordinates remain
  null. Pressure in Pa is calculated from primary psia. The secondary label is retained
  even where the numerical check flags a conflict.
- `detail_issues.jsonl` records unsupported identities and quality flags.
  `detail_links.jsonl` compares summary series against detailed tests, including prior
  status and the count of comparable pressures. No row is merged.

Review matching uses library ID, API, depth, plug, condition, and block. A leading API zero
is restored for the summary candidate only when corroborated by the detailed workbook's
index. Review keys trim plug whitespace and remove depth rounding noise within 1e-9 ft
of a hundredth of a foot. For unique identities, the curve check compares saturation
at equal reported psia values observed once per curve, allowing 0.11 percentage points
for reported rounding. Missing plug labels, placeholder well IDs and duplicate keys
remain unresolved or ambiguous. The previous exact-key outcome is retained.

Verified paired run: 228 detail sheets, 383 source series and 13,326 source rows.
187 rows have no primary pressure and 1,705 have no saturation. Of the 194 previously
unresolved summary series, 82 now have corroborated review candidates and 112 still
lack a unique candidate. The detailed unit labels on #16_Amb_@_7053 and
#27_Amb_@_7808.7 say MPa while the numbers are consistent with kPa.
The summary Appendix 1 counts remain as reported in the baseline.

## Выпуск paired-0.3

Выпуск строится из опубликованного снимка `paired-0.2`, без книг Excel, сети и базы:

```sh
uv run python -m geolab.ingest.mesaverde_release snapshot.json \
  --card datasets/cards/mesaverde-2009/paired-0.3.json --out data/release/paired-0.3
```

`snapshot.json` — сохранённые страницы и запись каталога. Его создают функции
`load_public_release` и `saved_snapshot` из `geolab.public_data`. Сборка принимает только
проверенный снимок и сверяет его контрольную сумму. В новой папке появляются `snapshot.json`,
`report.json`, `profile.json` и `publication.sql`. Все они содержат сведения из набора,
поэтому в Git их не добавляют.

| | paired-0.2 | paired-0.3 |
| --- | --- | --- |
| Опыты MICP | 759 | 228 |
| Кривые | 759 | 383 |
| Измерения | 57 943 | 35 162 |
| Образцы | 2343 | 2189 |

Что меняется:

- Кривая публикуется один раз, по подробному файлу. Адрес сводной записи хранится в описании
  опыта в поле `second_readings`.
- Шесть блоков циклического листа составляют один опыт: три цикла, в каждом дренирование и
  пропитка. Адреса блоков хранятся в поле `blocks`.
- `step_index` циклического опыта идёт по ходу испытания. Ступени пропитки начинаются с
  наибольшего давления. Это вывод из строения листов, а не запись времени, и он отмечен в
  `processing_reference`. Номер исходной строки остаётся в `step_id` и адресе ячейки.
- `protocol_reference` содержит название испытания с листа, `effective_condition_set_id` — его
  вид. Чистое давление обжима записано как `effective_stress` только там, где его указал
  источник. Набор условий без числа означает, что число не указано.

Исходные значения, единицы и адреса ячеек не меняются. Фаза, базис насыщенности и соглашение о
давлении остаются неизвестными.

Спорные места, которые сборка сохраняет и перечисляет в отчёте:

- `#32_Amb_@_4899` и `#32_C.S._@_4899` содержат одну кривую; `#5_C.S._@_11460.6` и
  `#5_C.S._@_11552.3` содержат одну кривую для двух глубин;
- три границы блоков из 155 не непрерывны: `#13_Drain-Imb_@_6404.8` (блоки 1 и 2, насыщенность),
  `#24_Drain-Imb_@_5618.3` (1 и 2, давление), `#27_Drain-Imb_@_7853.5` (5 и 6, пустой блок);
- две сводные кривые названы опытами без обжима, а подробные листы — опытами с обжимом;
- у испытания на глубине 4416,6 ft код образца в сводной таблице `LD43C`, а в подробном файле
  `B43C`.

Сценарий публикации выполняет владелец или Claude по его явному указанию. Чтобы отозвать
выпуск, достаточно удалить запись `paired-0.3` из `public.geolab_published_catalog`.
Опубликованный `paired-0.2` при этом не меняется.
