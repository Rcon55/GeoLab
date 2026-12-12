# Petrophysics data contract — draft 0.1 (legacy interchange profile)

**Scope note (2026-12-12):** this document describes the initial flattened CSV/Parquet interchange draft, not the deployed relational schema. The deployed [research database architecture](../architecture/database.md) separates series, steps, measurements and conditions and scopes IDs by dataset release. Porosity and permeability columns in the legacy sample profile are export/import conveniences, not canonical sample attributes. Treat capillary_points as a derived interchange representation; map explicitly to series and steps. Do not assume that this draft is a complete or lossless export contract.

Long-format tables joined by stable string IDs. Use UTF-8 CSV for fixtures and Parquet for standardized data. SI internally; preserve source units and raw values in provenance. Null means unknown, never zero. IDs are namespaced by dataset. Do not silently infer units.

## samples
dataset_id, sample_id (unique within dataset), field_id?, well_id?, depth_m?, lithology?, porosity_fraction?, absolute_permeability_m2?, permeability_method?, origin (measured/calculated/synthetic). Sample properties may come from separate experiments; retain their provenance.

## experiments
dataset_id, experiment_id (unique), sample_id (foreign key), measurement_method (MICP/porous_plate/centrifuge/other), branch (drainage/imbibition/other/unknown), wetting_phase, nonwetting_phase, pressure_convention, temperature_k?, confining_pressure_pa?, interfacial_tension_n_m?, contact_angle_deg?, saturation_basis, origin.

## capillary_points
dataset_id, experiment_id (foreign key), point_index (unique within experiment), capillary_pressure_pa, saturation_fraction, saturation_phase, origin, source_file?, source_row?. Pc = P_nonwetting - P_wetting for the normalized convention; negative Pc may be physically valid in some systems. Never enforce positivity globally. For MICP retain mercury saturation, do not relabel as Sw; any conversion requires an explicit model and assumptions. Distinguish total/effective saturation.

## Further tables
Electrical and NMR measurements, repeated porosity and absolute permeability, fluid properties, relative permeability, provenance. Store measurement conditions per experiment; unknown fields remain null.

## Quality checks
- Non-null IDs and referential integrity; unique point indices.
- Finite numeric values; fractions in [0,1], permeability nonnegative, temperature >0 K when provided.
- Units declared and converted explicitly. Preserve signed pressure and original convention.
- Flag non-monotonicity by branch and method as a warning, not automatic deletion.
- Never pool data across phases/methods blindly; separate measured, calculated and synthetic data.
- Split train/test by sample, then well/field if available. No point-level random leakage.

Initial synthetic CSV fixture under datasets/synthetic demonstrates point structure only. Schema is provisional pending review of real files; do not claim it is complete or an industry standard.
