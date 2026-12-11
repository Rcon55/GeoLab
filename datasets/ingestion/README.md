# Preparing source datasets / Подготовка исходников

Start with original files, not with manually rewritten tables. One folder per dataset and version, outside Git (e.g. data/raw/<dataset-id>/<version>/). Keep original downloads unchanged; do not upload employer/confidential files. Start with 3–5 well-documented datasets, ideally CC BY 4.0 or CC0, and record exact file-level license and attribution. A DOI or open access is not permission. If uncertain, provide the source link only, mark pending.

Copy manifest.example.json and fill the source information. Compute SHA-256 locally (macOS: shasum -a 256 filename; Linux: sha256sum filename). Preserve original filenames and note exact sheet, table, cell or row locators. For Excel do not remove sheet headers or combine samples in the original. Include accompanying articles/methods as links, and files only where authorized. Record experiment method, fluid pair, drainage/imbibition, pressure convention, units, saturation phase and basis. Do not infer missing values. Keep mercury saturation distinct from water saturation and measured properties distinct from calculated/synthetic.

Optional mapping.csv maps each field from source to canonical schema. No manual SI conversions required at collection. See ../../docs/science/petrophysics-data-contract.md. All samples, experiments and points preserve original grouping.

No actual upload endpoint yet. A maintainer will review rights, validate data, create a reproducible transformation and import into staging; publication and model training require separate review. Never commit real source files to Git. Do not share secrets or private data in issues or chat.

Revision 0.2: retain separate measurements for each method, sample, condition, acquisition step, phase and replicate. Do not pivot or average before ingestion. Map numeric columns to property/series codes and original units; preserve all experimental conditions as source columns, and identify whether reported pressure is absolute/gauge/differential. Curve pairing and saturation basis must be recorded. Earlier mapping example is superseded.
