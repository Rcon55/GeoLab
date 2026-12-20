# Building capillary pressure and saturation models

[Русская версия](ru/README.md)

How much water remains 20 m above the free-water level? Pressure alone cannot answer that question. The same pressure can leave one plug nearly full of water and another mostly drained. Start by identifying the experiment, then choose a curve, then test whether it transfers to another plug.

These are teaching notes for two-phase, quasi-static petrophysics. All chapter calculations are original **synthetic** examples. The [practical guide](studies.md) links to external measurements, numerical studies and published fits. Only the [Capillary Lab documentation](../capillary-lab.md) describes current software. No model here is validated for operational use.

## Choose a method

| Question | Chapters in suggested order | Observable to check |
|---|---|---|
| What did the instrument measure? | [Centrifuge inversion](centrifuge.md) · [Washburn and fluid scaling](washburn.md) | Mean versus local saturation, intrusion versus water |
| Where is the transition zone? | [Hydrostatic conversion](height.md) · [Tabulated curves](table.md) | Entry height and interpolation sensitivity |
| Is there a distinct entry pressure? | [Brooks–Corey](brooks-corey.md) · [van Genuchten](van-genuchten.md) · [Kosugi](kosugi.md) | Plateau, knee and tail |
| Do plugs collapse onto one relation? | [Leverett J](leverett.md) · [Piecewise J](piecewise-j.md) · [Johnson](johnson.md) | Residuals by permeability and facies |
| Are multiple pore systems resolved? | [Thomeer](thomeer.md) · [Multimodal Thomeer](multi-thomeer.md) · [Durner](durner.md) · [Fractal scaling](fractal.md) | Steps and slopes over distinct pressure ranges |
| How can I model saturation directly with height? | [Lambda](lambda.md) · [Skelt–Harrison](skelt-harrison.md) · [Cuddy](cuddy.md) | Agreement with independent logs |
| What if pressure changes sign or flow reverses? | [Skjæveland](skjaeveland.md) · [LET](let.md) · [Land trapping](land.md) · [Killough scanning](killough.md) | Zero crossing, branch and endpoint |

The selection covers common reservoir workflows and related retention models. A conversion, a pore diagnostic and a trapping endpoint answer different questions from a fitted drainage curve. Relative permeability, dynamic displacement, three-phase closures, pore-network simulation and machine learning need separate studies.

## One point, three possible curves

![Three synthetic curves cross at 20 kPa and 0.60 water saturation. Brooks–Corey has an entry plateau and Kosugi has the lowest high-pressure tail.](drainage.svg)

All three pass through $S_w=0.60$ at 20 kPa with endpoints 0.20 and 1. Recreate the plot using pressure in kPa. For Brooks–Corey use $P_e=10$ kPa and $\lambda=1$. For van Genuchten use $n=2$, $m=0.5$ and $\alpha=\sqrt3/20$ kPa⁻¹. For Kosugi use $P_m=20$ kPa and $b=\ln2$. At 10 kPa the three predictions are 1.000, 0.805 and 0.873. A measurement there would help distinguish the entry plateau from smooth drainage.

## Before fitting

1. Keep dataset, release, specimen, experiment, series, branch, cycle, replicate and step keys. Preserve source order, units, cell locators, conditions and exclusions. Follow the [observation contract](../petrophysics-data-contract.md) and [QC rules](../capillary-lab.md). Unknown phase, pressure reference or sign blocks physical conversion. Never replace a blank by zero or pool reversal paths.
2. Use pressure differences in Pa, length in m, density in kg/m³, permeability in m², interfacial tension in N/m and fractions throughout unless explicitly labelled. Convert 1 mD to about 9.869233 × 10⁻¹⁶ m². State the porosity basis, permeability direction, stress, temperature, fluid pair and contact-angle convention. Logarithms of dimensional quantities use a stated reference unit.
3. In the water-wet drainage lessons, $P=P_{nw}-P_w$ and water is wetting. Increasing positive pressure displaces water. In oil–water lessons keep $P_o-P_w$ even if wetting preference changes. Mercury intrusion uses its own positive differential. Record the transformation and preserve the original sign.
4. Set $s=(S_w-L)/(U-L)$ and $S_w=L+(U-L)s$ with $0\le L<U\le1$. Here $L$ is a lower water endpoint and $U$ is the upper endpoint for this path, often 1 on primary drainage. Use $U=1-S_{nr}$ only for a compatible trapped nonwetting endpoint on the same basis. A last measurement need not be an asymptote. Estimate endpoints independently or profile plausible ranges. Flag out-of-range observations. Do not clip them.
5. Plot raw points by acquisition order and again against pressure. Show zero and negative pressure on linear axes. Use a second positive log-pressure panel for the tail. Label measured, converted, fitted and predicted series separately. Keep a table of excluded steps and reasons.

## Fit a curve versus predict a new plug

For pressure-controlled observations a useful starting objective is

$$
Q=\frac{1}{N}\sum_{i=1}^N\frac{\sum_j w_{ij}(S_{ij}-\hat S_{ij})^2}{\sum_j w_{ij}}.
$$

Each of the $N$ plugs has equal total influence. Use positive weights, initially one, or document measurement variances. For saturation-controlled experiments fit pressure residuals instead. When both axes are noisy, examine an errors-in-variables fit. Log fits change weighting. Always score back on the intended physical scale.

- **Reconstruction.** Estimate parameters on one curve and examine signed residuals versus pressure. Report bounds, starts, convergence, pressure support and sensitivity to endpoints. Removing one interior step tests interpolation only.
- **Prediction.** Split by specimen before estimating endpoints, transforms, rock groups, knots or parameters. Hold out whole wells or fields where possible. Specify how a new plug receives its parameters from training data and available properties. Using its own curve to choose them invalidates the test. Compare only on common support and report coverage separately.
- **Report.** For errors $e=\hat S_w-S_w$, give mean absolute error, root mean square error and mean signed error per plug, then average each metric across plugs. Errors of +0.02 and −0.04 give 0.030, 0.0316 and −0.010 respectively. Bootstrap whole plugs or wells for uncertainty when enough groups exist. Vary the free-water level, fluid scaling and endpoints separately. Check bounds, monotonicity, limiting cases and reversals even when error is small.

A useful submission includes the source/version and rights record, a mapping of axes, a QC ledger, a parameter table with units, observed and fitted curves, a residual plot and one case where the method fails. [Start the practicals](studies.md).
