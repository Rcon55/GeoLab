# Capillary Lab — initial specification

Research question: can direct prediction of Sw from measured rock properties improve generalization versus Leverett J?

Input: sample identifiers, porosity fraction, permeability with explicit unit, capillary pressure, saturation, measurement method and drainage/imbibition branch. Record fluid pair, wettability, interfacial tension, contact angle and pressure convention when known; do not mix incompatible experiments.

Baselines: Leverett J = Pc sqrt(k/phi)/(sigma cos(theta)) with SI units and a defined sign convention; piecewise J curve; Brooks–Corey; van Genuchten. Define effective saturation and residual endpoints explicitly. Use constrained fitting and document parameter bounds. Evaluate MAE/RMSE, per-sample errors, extrapolation and monotonicity; split by sample and where possible by well/field. Keep test sets independent.

Sprint 01 demo: Pc = (rho_w - rho_hc) g h, for static fluids with constant densities, height above free-water level and Pc = P_hc - P_w. This is a pressure conversion, not a saturation predictor; no field calibration implied.

MVP: input mapping, QC, interactive curves, baselines and comparison, export with metadata. Direct multivariate methods follow after baseline validation.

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

### Mesaverde baseline for the first rules

The read-only run on public snapshot `mesaverde-2009/paired-0.2` checked 759
source series and 24,815 acquisition steps. It found 22,726 usable pairs under
the base rules, 2,089 steps with a missing axis, and one segment with fewer than
two usable pairs. No base rule errors were reported. No points met the explicit
phase and branch requirements for the monotonicity comparison. The two known
secondary pressure-unit conflicts remain in the source import report. This
first QC pass reads canonical pressure and saturation observations.
