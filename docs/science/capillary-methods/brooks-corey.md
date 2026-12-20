# Brooks–Corey drainage

[Русская версия](ru/brooks-corey.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

A connected nonwetting phase enters above a threshold $P_e>0$. A power law approximates the remaining wetting fraction after entry. With positive pore-size index $\lambda$,

$$
s=1\quad(0\le P\le P_e),\qquad s=(P_e/P)^\lambda\quad(P>P_e).
$$

For $0<s<1$, $P=P_e s^{-1/\lambda}$. Larger $\lambda$ makes drainage faster at fixed pressure ratio. At $s=1$ the inverse is an interval. Zero effective saturation is a limit.

Bracket entry between the last full point and first resolved loss. For fixed endpoints, regress $\ln s$ against $\ln(P/P_0)$ on the declining limb. The slope is $-\lambda$ and the intercept is $\lambda\ln(P_e/P_0)$. Refine on the original saturation scale including the plateau. Without near-entry samples the threshold may be poorly constrained.

## Worked construction · synthetic

Set $L=0.2,U=1$. At 10, 20 and 40 kPa let $S_w=1,0.60,0.40$. Effective fractions are 1, 0.50, 0.25. Each pressure doubling halves $s$, so $\lambda=1$. Back-substitution gives $P_e=20(0.5)=10$ kPa. A check at 80 kPa predicts 0.30. Treating the final observed 0.40 as $L$ would make its log undefined.

## Practice

1. Rebuild the [Berea curve](studies.md#berea) from the published parameters and compare with Fig. 8.
2. Compare the threshold with a smooth [van Genuchten](van-genuchten.md) fit on [DaRUS](studies.md#darus). Plot residuals around first entry. A second step suggests more than one pore population.

## Reading

- Brooks & Corey (1964), [Hydraulic Properties of Porous Media](https://wipp.energy.gov/library/CRA/CRA-2014/References/Others/Brooks_Corey_1964_Hydraulic_Properties_ERMS241117.pdf), Hydrology Paper 3.
- Krevor et al. (2012), [Relative permeability and trapping of CO₂ and water in sandstone rocks](https://doi.org/10.1029/2011WR010859), Table 2.
