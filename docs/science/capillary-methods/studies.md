# Practical guide to public data and worked studies

[Русская версия](ru/studies.md)

[Handbook](README.md) · [GeoLab data policy](../../../DATA_POLICY.md)

Start with Berea to check a published curve by hand. Use GFZ for a first independent laboratory fit, DaRUS for a numerical benchmark and Mesaverde for a multi-well project. Each section distinguishes source material from suggested work. The calculations here use published coefficients or synthetic examples. No external archive has been run through GeoLab for this guide.

**Before acquiring files**, verify terms for the specific version, permitted local use and attribution. Public links alone grant no redistribution rights. Record authors, DOI, version, access date, file checksum, license evidence and transformations. Keep authorized originals unchanged in an ignored local cache. Check code, figures and derived work separately. Never commit study files or upload student data. A paper link can require library access.

## Berea

**Published fit and comparison plot.** Krevor, Pini, Zuo & Benson (2012), [Relative permeability and trapping of CO₂ and water in sandstone rocks at reservoir conditions](https://doi.org/10.1029/2011WR010859), Table 2 and Fig. 8. This is a parameter reconstruction. The table does not supply raw observations for refitting.

1. Read the Berea row. Use entry pressure 2500 Pa, water endpoint 0.11 and index 0.67 with upper endpoint 1 in [Brooks–Corey](brooks-corey.md).
2. In a spreadsheet enter positive pressures in Pa in column A. For row 2 use `=IF(A2<=2500,1,0.11+0.89*(2500/A2)^0.67)`. These are **predicted** fractions. The rounded checkpoints below were calculated from the equation.
3. Plot water fraction horizontally and pressure vertically. Compare the knee and decline to Fig. 8, matching units and scales. Recompute for Paaratte using its own row. The paper reports no reasonable fit for Tuscaloosa. Leave the missing parameters unavailable.

| Pressure (kPa) | 2.5 | 5 | 10 | 20 |
|---|---:|---:|---:|---:|
| Predicted water fraction | 1.0000 | 0.6694 | 0.4616 | 0.3310 |

Explain why the entry pressure alone cannot rank remaining water at high pressure. Which differences between rocks matter in the tail?

## Sandstone

**Measured branches.** Kummerow & Spangenberg, [GFZ Data Services](https://doi.org/10.5880/GFZ.KHAG.2025.005) ([catalog record](https://b2find.eudat.eu/dataset/547d6c0a-bcbd-578b-9fc4-fc27f959ac3f), CC BY 4.0). Two sandstone specimens, porous membrane experiments, drainage and imbibition with electrical and elastic measurements. The following fit is a student exercise.

1. Select one specimen. Record fluid identities, pressure convention, saturation basis, equilibration criterion and test conditions from the release. Keep step order and label the turn. Plot both paths with arrows. Confirm the pressure and saturation series refer to the same steps.
2. For a verified water-wet drainage branch, make columns for pressure in Pa, measured water fraction, predicted fraction and signed error. Use separate cells for endpoints and scale parameters. Fit [Brooks–Corey](brooks-corey.md) and [van Genuchten](van-genuchten.md) by minimizing the sum of squared errors with the handbook constraints. Compare with [table interpolation](table.md) at the same omitted interior steps.
3. Report near-entry bias and tail error separately. At three pressures in common support tabulate the signed difference between return and drainage water fractions. A full return loop by itself does not identify intermediate scans.
4. Repeat on the second specimen. Separate two reconstructions from a transfer test with all parameters frozen on the first. Two specimens cannot establish field generalization.

**Additional measured data.** Iglauer et al., [CO₂–brine–sandstone corefloods, v1](https://doi.org/10.17632/zysdrt29ft.1), CC BY 4.0. Audit phase conditions and pressure definition before comparison. The record describes experimental data. No specific fitted parameter table is assumed.

## DaRUS

**Numerical drainage, scripts, parameters and plots.** [Gehring et al., carbonate precipitation in column samples](https://doi.org/10.18419/DARUS-1713). Check the archive terms and release version. The curves come from pore-network simulations based on sample characterization. They are useful for checking algorithms independently of laboratory noise.

1. Find a simulation's `test_pnm_2p_static_pc-s-curve.txt` in the modelling archive. Match the sample and network identifiers to the fit records. Verify pressure units and column order in the input and scripts.
2. Read `fitting_pcSwBrooksCorey.m` and `fitting_pcSwVanGenuchten.m` for endpoint conventions, fitting direction, bounds and averaging. Reconstruct one curve from `parametersBrookCorey.csv` (source spelling) and `parametersVanGenuchten.csv`. A Dataverse tabular export may have a different extension.
3. Compare the van Genuchten result with `3DpcSw_VG.eps` at the same aggregation level. A sample-average fit can differ from an individual network. Refit with the same objective before testing a different one. Keep related networks together when splitting.

## Mesaverde

**Public workbooks and a published five-model study.** [Kansas Geological Survey, December 2009](https://www.kgs.ku.edu/mesaverde/datalist.html) lists the Appendix 4 capillary pressure XLS and summary petrophysical XLSX. Review file-specific terms. See [GeoLab extraction notes](../mesaverde-import.md) and [QC baseline](../capillary-lab.md). [Abdollahian, Tadayoni & Junin (2019)](https://doi.org/10.1007/s13202-018-0594-5) provide the following comparison targets.

| Figure | Published construction | Student check |
|---|---|---|
| 3 | Closure correction | Compare onset before and after the declared correction |
| 5 | [Brooks–Corey](brooks-corey.md) | Inspect the effect of fixing irreducible saturation to zero |
| 6 | [Leverett J](leverett.md) | Check group 3 scatter against an unscaled plot |
| 7 | [Skelt–Harrison](skelt-harrison.md) | Check the shift and height units in group 4 |
| 8 | [Lambda](lambda.md) | Separate the single-curve exponent from its rock-property regression |
| 9 | [Thomeer](thomeer.md) | Trace bulk intrusion to the paper's water proxy |
| 10 | Lambda versus logs | Check datum and vertical support in three wells |

Start with one Piceance well and one test block. Record workbook, sheet, cells, library ID, API, plug, depth, condition, cycle and branch. Plot **reported** wetting fraction against reported pressure. Audit the primary psia reference and conflicts with secondary units. Require unique, reviewed links to Appendix 1 for porosity or permeability. Missing metadata stop the affected physical interpretation. They do not prevent plotting labelled source observations.

Only after validating pressure differences, closure, fluid scaling and the saturation analogy, compare models within rock groups. Reserve a complete well before learning groups or fitting regressions. Exact reproduction requires the authors' sample selection, corrections, fluid assumptions and log alignment. The workbooks alone do not establish that match. [Piecewise J](piecewise-j.md), [Johnson](johnson.md) and [Cuddy](cuddy.md) are proposed extensions here.

## Mercury

**Measured intrusion and withdrawal.** Tanino (2018), [four sandstones and three limestones, v1](https://doi.org/10.17632/9f4898jfr9.1), CC BY 4.0. The [associated study](https://doi.org/10.1029/2011WR011712) reports properties for the rock set. Verify specimen identity before combining them. Different plugs of the same rock are not interchangeable.

Separate injection from withdrawal. Compare [Washburn radii](washburn.md), [one](thomeer.md) and [two](multi-thomeer.md) intrusion systems and a [fractal interval](fractal.md). Keep a common volume basis and state how much the result changes with closure. These are suggested fits.

**Worked carbonate workflow.** The [Arab-D notebook repository](https://github.com/Philliec459/NEW-Carbonate-Characterization-Workflow-Jupiter-Notebook-Modules-with-Clerke-Arab-D-Calibration-Data) illustrates rock characterization and saturation modelling with Clerke calibration data. Trace a fitted parameter set to a reconstructed pressure curve. Check the repository revision, notebook terms and separate data rights. Access to fitted parameters need not include original measurements.

## Retention

**Measured soil data, fitted parameters and calculated curves.** Hohenbrink et al. (2023), [GFZ data](https://doi.org/10.5880/FIDGEO.2023.012), [file dictionary](https://datapub.gfz-potsdam.de/download/10.5880.FIDGEO.2023.012-Necwzbu/2023-012_Hohenbrink-et-al_Data-Description.pdf) and [open paper](https://essd.copernicus.org/articles/15/4417/2023/). Check release terms independently of article licensing.

1. Choose one sample ID in `MetaData.csv`. Use it across `RetMeas.csv`, `Param.csv` and `HydCurves.csv`. Separate measured points from model grids. Use the VGM parameters for the [van Genuchten](van-genuchten.md) exercise.
2. Keep volumetric water content $\theta$ as the observed variable. Predict $\theta=\theta_r+(\theta_s-\theta_r)s$. Do not label it reservoir water saturation. If a field is pF, convert via $H=10^{\mathrm{pF}}$ cm of suction head before applying a head-based scale. Confirm units from the dictionary.
3. Compare your equation with the stored model grid, then with measured points. The published fit jointly used retention and conductivity. A retention-only fit may differ. Try [Kosugi](kosugi.md) and [Durner](durner.md) as extensions. The archive's PDI model is distinct from the two-component Durner sum.

## Trapping

**Measured initial and residual states and a data paper.** Ni et al. (2019), [nine sandstone cores, v2](https://doi.org/10.17632/wrgdmhyrps.2) and [experimental description and plots](https://doi.org/10.1016/j.dib.2019.104249). Check the version terms and match drainage and post-imbibition maps within each experiment.

For [Land](land.md), compare paired core averages with local pairs using the same pore-volume weighting and valid spatial mask. Fit on eight cores and rotate the held-out core. Plot residuals by rock. A nonlinear model evaluated at the mean need not equal the mean of local predictions. CT pixels from one plug cannot serve as independent validation cores. Saturation maps alone cannot supply [scanning pressures](killough.md).
