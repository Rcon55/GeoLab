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
