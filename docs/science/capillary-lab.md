# Capillary Lab — initial specification

Research question: can direct prediction of Sw from measured rock properties improve generalization versus Leverett J?

Input: sample identifiers, porosity fraction, permeability with explicit unit, capillary pressure, saturation, measurement method and drainage/imbibition branch. Record fluid pair, wettability, interfacial tension, contact angle and pressure convention when known; do not mix incompatible experiments.

Baselines: Leverett J = Pc sqrt(k/phi)/(sigma cos(theta)) with SI units and a defined sign convention; piecewise J curve; Brooks–Corey; van Genuchten. Define effective saturation and residual endpoints explicitly. Use constrained fitting and document parameter bounds. Evaluate MAE/RMSE, per-sample errors, extrapolation and monotonicity; split by sample and where possible by well/field. Keep test sets independent.

Sprint 01 demo: Pc = (rho_w - rho_hc) g h, for static fluids with constant densities, height above free-water level and Pc = P_hc - P_w. This is a pressure conversion, not a saturation predictor; no field calibration implied.

MVP: input mapping, QC, interactive curves, baselines and comparison, export with metadata. Direct multivariate methods follow after baseline validation.
