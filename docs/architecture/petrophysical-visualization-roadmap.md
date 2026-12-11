# Petrophysical visualization roadmap

Goal: practical functional coverage comparable to Techlog's visualization workflows, with independent implementation and an open, extensible chart architecture. Not a claim of exhaustive parity or a clone of proprietary UI, charts, reference tables or algorithms.

Public reference sources:
- SLB Techlog Base: https://www.slb.com/products-and-services/delivering-digital-at-scale/software/techlog-wellbore-software/techlog/techlog-core-systems/techlog-base
- SLB TechStat: https://www.slb.com/products-and-services/delivering-digital-at-scale/software/techlog-wellbore-software/techlog/techlog-core-systems/techlog-techstat
- SLB Advanced Plotting: https://www.slb.com/products-and-services/delivering-digital-at-scale/software/techlog-wellbore-software/techlog/techlog-geology/techlog-advanced-plotting
- SLB Wellbore Stability: https://www.slb.com/products-and-services/delivering-digital-at-scale/software/techlog-wellbore-software/techlog/techlog-geomechanics/techlog-wellbore-stability

## P0 — daily interpretation
- Multiseries crossplots: independent data sources and variables, group/color/size/symbol, log/inverse axes, ranges, legends, zoom, brush, equations and calibration overlays, editable curves, filters, export. Current: one table with categorical series, global style and linked selection; remaining features not implemented.
- Histogram/CDF: grouped and normalized counts, fixed shared bins, quantiles, statistics, selection. Current: histogram and type-7 quantiles, selection scope.
- LogView: depth/time reference, multiple tracks, linear/log axes per curve, shared depth zoom and cursor, fill between curves, core points, flags, zones, interval editing. Requires LAS loader and reference model; prioritize after shared selection.
- Line/curve plots: multiple series, missing intervals, units, uncertainty, editable knots, model comparison.
- Selection: stable IDs, linked graphs and table, explicit selection vs filter, shared domain and cross-dataset joins; current: crossplot -> histogram/table within one loaded table.
- Layouts: configurable workspace, chart editor, import/export versioned configuration, print and image export.

## P1 — analysis
Scatter matrix, correlation heatmap, density/hexbin, box/violin, cumulative distributions, Q-Q, ternary, 3D scatter, multiwell correlation panels, capillary and saturation-height models, variograms, rock-type comparisons.

## P2 — specialized
Borehole images, NMR spectra, dip and stereonet/rose, cross-sections, field maps and 3D trajectories; evaluate specialty renderers and licenses.

## GeoLab-specific opportunities
Interactive capillary model comparison with grouped validation and uncertainty; error/residual plots; local data QC and provenance; analog cohort comparisons; multivariate petrophysical model explanations and applicability domain; reproducible chart configuration and model/data lineage. Benchmark visualization engines by workload, not popularity.

## Definition of done per chart family
Document source schema and units, settings, selection semantics, performance envelopes, missing/invalid handling and test fixtures. Keep numeric transforms and row IDs independent of rendering. Verify selection after filtering and grouping, zoom, resize, export, disposal and browser performance. Do not reproduce proprietary reference chart assets without explicit permission.
