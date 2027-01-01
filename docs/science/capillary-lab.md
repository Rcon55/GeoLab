# Capillary Lab — initial specification

[Руководство по капиллярным моделям на русском](capillary-methods/ru/README.md)

The first shared model in Studio is the [Leverett J-function](leverett-model.md) with four forms of the common curve.

See the [capillary modelling handbook](capillary-methods/README.md) for theory and exercises beyond the current implementation.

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

Pressure is normalized to Pa from Pa, kPa, MPa, bar, atm, at or psi. The unit code does not state whether pressure is absolute or gauge. Saturation is normalized to a fraction from `1` or `%`. Original values, units and available source locations are retained. Pressure signs and reported pressure and saturation semantics are retained. In the example the pressure convention, saturation phase and effective conditions remain unknown.

For unit lookup outside curve assembly, use `geolab.units.capillary_factor(quantity, unit)`. For example, `capillary_factor("capillary_pressure", "kPa")` returns `1000.0`, and `capillary_factor("saturation", "%")` returns `0.01`. Multiply a numeric source value by the factor. A result of `None` indicates a missing or unsupported unit. The factors use the [versioned Core resource](../../src/geolab/units/units-v1.json) shared with portable projects. The capillary contract accepts the exact codes listed above.

Curves are grouped by dataset, version, sample, experiment, branch, cycle and replicate. Pairing requires matching step identity, index and effective conditions. Two unknown condition references allow a compatibility pair with unknown conditions. By default, accepted and unreviewed observations are eligible. Set `accepted_only=True` to restrict eligibility to accepted observations. If a segment has multiple candidate series, pass an explicit `selected_series` mapping from segment to pressure and saturation series IDs.

The result exposes compatibility curves and diagnostics. Missing axes, ambiguous steps or series, incompatible conditions, invalid values and excluded quality flags explain gaps or unavailable curves. Unsupported local units fail the mapping. Curves require at least two usable pairs. A finite saturation outside the interval from zero to one raises `saturation_range` while retaining the value for compatibility with the current display. Use diagnostics before scientific interpretation.

The [shared synthetic fixture](../../datasets/fixtures/synthetic-capillary-curves.json) checks assembly parity with Studio's TypeScript implementation. Studio still owns display units and log-axis breaks. Studio runs the browser quality check described below. Switching Studio callers to Core requires a separate change and a replay of the browser baseline.

## Reusable quality control

Quality control is an independent operation on normalized measurements. Run it at
intake to inspect a source and at the start of model preparation to document the
selected data. Both callers use the same implementation and receive a report
with counts, severity, experiment/step IDs, and original cell locators. The report
does not change measurements or act as a scientific approval. Intake can keep
a dataset with issues. Model preparation must explicitly record the selected
series, interval, and how any blocking issues were resolved before a fit is run.

### Modeling stages

1. Choose the dataset and map local columns explicitly when local curve mapping is available.
2. Run quality control and review the flagged steps. This precedes model setup.
3. Select eligible branches, conditions and fit intervals, then fit the model.
4. Evaluate on held-out sample or well groups and export results with provenance.

The first implementation runs at public dataset intake and as the first action in
Capillary Lab. Curve review becomes available after the check, including when issues
exist, so they can be investigated. Local file mapping and model fitting are later
work. There is no automatic editing, smoothing, deletion, or zero filling.

The base checks cover missing identities, missing or ambiguous pairs, inconsistent
acquisition indices, finite values, canonical Pa and fraction units, saturation
in [0,1], matching step conditions, and source quality exclusions. A segment
with fewer than two usable pairs is flagged. Signed differential pressures and
initial zero-pressure rows are allowed. Branches, cycles, and replicates are
checked separately. The optional direction check only flags a decrease in
explicitly identified mercury saturation across adjacent, increasing-pressure
MICP drainage steps in the same pressure/saturation series and recorded condition
identity. Its 1e-10 fraction tolerance accounts for floating-point noise only.
Unknown saturation phase or branch is not guessed. In Mesaverde, this means the
initial direction check may be unavailable until metadata are confirmed.

### Rules owned by Core

`geolab.petrophysics.capillary_quality.audit_curves(rows)` is the reference
implementation. Studio runs `capillary_quality.ts`, and both are checked against
`tests/fixtures/s05_curves.json`. The report carries `geolab-capillary-quality-v1`,
the curve segment and the measurement references of every issue.

Two rules look at whole curves:

- `stepOrder`: with a recorded branch, pressure from nonwetting to wetting phase is
  expected to rise with the step index in drainage and fall in imbibition. The rule
  applies to MICP or to the `nonwetting_minus_wetting` convention. A warning may mean
  that the index follows source rows. Steps are never reordered.
- `doubleReading`: two curves of one sample may be one measurement read from two
  records. They must share pressures (relative difference up to 1e-6) with at least
  five saturation values that differ by more than the tolerance, and agree within
  0.0011 at every shared pressure. The tolerance is the 0.11 percentage points of
  source rounding used in the [Mesaverde import](mesaverde-import.md). Curves with
  different methods, phases, bases, recorded branches or recorded cycles are not
  compared. No warning does not prove that two curves are independent.

On 2026-12-28 the published `mesaverde-2009/paired-0.2` snapshot gave 89 `stepOrder`
and 261 `doubleReading` warnings. The source itself links 260 of those pairs. It links
301 pairs in total, so the rule misses curves whose shared range is short.

### Mesaverde baseline for the first rules

The read-only run on public snapshot `mesaverde-2009/paired-0.2` checked 759
source series and 24,815 acquisition steps. It found 22,726 usable pairs under
the base rules, 2,089 steps with a missing axis, and one segment with fewer than
two usable pairs. No base rule errors were reported. No points met the explicit
phase and branch requirements for the monotonicity comparison. The two known
secondary pressure-unit conflicts remain in the source import report. This
first QC pass reads canonical pressure and saturation observations.
