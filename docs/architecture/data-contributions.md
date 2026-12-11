# Voluntary data contributions — design proposal

Goal: build high-quality, lawful, reusable petrophysical benchmarks by making contributions valuable to researchers. No upload service, account system, training pipeline or reward program exists yet.

## Local-first
Users import and analyze their data locally by default. No automatic collection. Offer a separate opt-in workflow that previews exactly the sanitized tables and metadata proposed for release. Remove names, coordinates, exact depths when not necessary, internal IDs, filenames and hidden metadata; keep scientifically essential quantities, units, methods, branches and sample grouping. Check outliers/unique combinations for re-identification and commercial sensitivity. Do not promise anonymity. Never accept confidential or unauthorized employer data, even with names removed.

## Rights and release
Accept public contributions only from authorized rights holders with documented permission for the exact dataset and release. Require source, attribution preference, license, transformations, origin, quality and intended uses. Prefer CC BY 4.0 or CC0 where appropriate. Distinguish public publication, research use, commercial model training and possible model/weight redistribution; do not infer a grant from an upload. Public licenses generally cannot be revoked for copies already distributed under their terms. Explain this before publication. Initially accept only links to already public datasets or explicitly authorized open data after maintainer review, not private file uploads. For later restricted contributions, design access controls, retention, deletion, agreements and security review before accepting any files.

## Value exchange
- Free local QC, normalization, plots, fitted baselines and export for everyone.
- Opt-in benchmark report versus compatible cohorts, with minimum cohort size and suppression for rare groups.
- Optional attribution, dataset citation/DOI, contributor page or ORCID where appropriate; anonymous public credit optional, authorization still verified.
- Later consider credits for hosted computation or advanced reports only for reviewed, useful, deduplicated contributions; no rewards for unauthorized, synthetic-as-real or duplicated data. Never gate the open source library on data submission. Avoid pay-per-row incentives.

## Roadmap
1. Metadata-only catalog and synthetic examples (current).
2. Local Data Explorer and sanitization preview, manifest validation.
3. Pilot with explicitly cleared open datasets; publish quality-reviewed releases via Hugging Face/Zenodo.
4. Consider contribution portal and private staging only after governance, access, consent, retention and budget are approved.
5. Consider controlled research collaborations or commercial training only with explicit applicable permissions and separate agreements. No restricted datasets in public repositories.

Acceptance: opt-in, clear rights, no implicit transfers, reproducible provenance, duplicate detection, grouped validation, release review and visible limitations. The specific license and incentive design remain proposals, not legal advice or implemented policy.
