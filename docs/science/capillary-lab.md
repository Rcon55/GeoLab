# Capillary Lab — initial specification

Research question: can direct prediction of Sw from measured rock properties improve generalization versus Leverett J?

Input: sample identifiers, porosity fraction, permeability with explicit unit, capillary pressure, saturation, measurement method and drainage/imbibition branch. Record fluid pair, wettability, interfacial tension, contact angle and pressure convention when known; do not mix incompatible experiments.

Baselines: Leverett J = Pc sqrt(k/phi)/(sigma cos(theta)) with SI units and a defined sign convention; piecewise J curve; Brooks–Corey; van Genuchten. Define effective saturation and residual endpoints explicitly. Use constrained fitting and document parameter bounds. Evaluate MAE/RMSE, per-sample errors, extrapolation and monotonicity; split by sample and where possible by well/field. Keep test sets independent.

Sprint 01 demo: Pc = (rho_w - rho_hc) g h, for static fluids with constant densities, height above free-water level and Pc = P_hc - P_w. This is a pressure conversion, not a saturation predictor; no field calibration implied.

MVP: input mapping, QC, interactive curves, baselines and comparison, export with metadata. Direct multivariate methods follow after baseline validation.

## Core curve assembly

`geolab.petrophysics.capillary` provides a native Python interface to assemble experimental curves. Use `adapt_release(rows)` for already-loaded normalized release observations. For a parsed local table, declare the segment, column names, series identifiers and units with `adapt_local`. Supply a stable `step_id` and a nonnegative integer `step_index` per row. The local adapter expects numeric measurement cells and explicit source quality flags.

```python
from geolab.petrophysics.capillary import LocalColumn, Segment, adapt_local, assemble_curves

rows = [
    {"step_id": "s1", "step_index": 0, "pressure": 0, "saturation": 100,
     "quality_flag": "unreviewed", "source_locator": "synthetic:2"},
    {"step_id": "s2", "step_index": 1, "pressure": 2, "saturation": 80,
     "quality_flag": "unreviewed", "source_locator": "synthetic:3"},
]
source = adapt_local(
    rows,
    Segment("local-example", "1", "sample-a", "experiment-a"),
    pressure=LocalColumn("pressure", "kPa", "pc"),
    saturation=LocalColumn("saturation", "%", "sat"),
)
result = assemble_curves(source)
```

Pressure is normalized to Pa from Pa, kPa, MPa or bar. Saturation is normalized to a fraction from `1` or `%`. Original values, units and available source locations are retained. Pressure signs and reported pressure and saturation semantics are retained. In the example the pressure convention, saturation phase and effective conditions remain unknown.

Curves are grouped by dataset, version, sample, experiment, branch, cycle and replicate. Pairing requires matching step identity, index and effective conditions. Two unknown condition references allow a compatibility pair with unknown conditions. By default, accepted and unreviewed observations are eligible. Set `accepted_only=True` to restrict eligibility to accepted observations. If a segment has multiple candidate series, pass an explicit `selected_series` mapping from segment to pressure and saturation series IDs.

The result exposes compatibility curves and diagnostics. Missing axes, ambiguous steps or series, incompatible conditions, invalid values and excluded quality flags explain gaps or unavailable curves. Unsupported local units fail the mapping. Curves require at least two usable pairs. A finite saturation outside the interval from zero to one raises `saturation_range` while retaining the value for compatibility with the current display. Use diagnostics before scientific interpretation.

The [shared synthetic fixture](../../datasets/fixtures/synthetic-capillary-curves.json) checks assembly parity with Studio's TypeScript implementation. Studio still owns display units and log-axis breaks. The Core interface does not replace the Capillary Lab UI workflow or the applicability-aware monotonicity checks proposed in [PR #27](https://github.com/Rcon55/GeoLab/pull/27). Browser integration requires a separate caller switch and replay of the browser baseline.
