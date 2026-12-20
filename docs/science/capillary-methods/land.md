# Land residual trapping

[Русская версия](ru/land.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

After drainage, a return of wetting fluid can disconnect the nonwetting phase. Predict the residual nonwetting saturation $R$ after imbibition from its initial value $I$ at reversal. Use the same saturation basis for both. In this total pore fraction convention,

$$
R=\frac{I}{1+CI},\qquad C=\frac1R-\frac1I .
$$

Use $0\le I\le1$ and $C\ge0$. At zero invasion predict zero. The reciprocal estimate requires positive values and amplifies errors near zero. If effective fractions divide both saturations by $1-S_{wi}$, the corresponding coefficient is $C(1-S_{wi})$.

Pair each reversal with its own completed imbibition endpoint at comparable conditions. Fit $C$ directly against residual fractions over several reversal amplitudes. Verify $R\le I$ and check residuals against flow rate and heterogeneity. Record any pre-existing trapped phase. This relation alone supplies neither $P(S)$ nor the intervening scanning path.

## Worked construction · synthetic

A drainage endpoint $I=0.50$ followed by $R=0.25$ yields $C=4-2=2$. A second reversal at 0.25 predicts $R=0.1667$. For a two-phase water–gas system the final water fraction is 0.8333. With $S_{wi}=0.20$ the effective-basis coefficient is 1.6.

## Practice

1. Use the [nine-core study](studies.md#trapping) to plot initial and residual pairs. Include the equality line and distinguish core means from local observations.
2. Hold out one core. Compare a pooled coefficient with a rock-specific estimate only if the latter is available independently. A single reversal fixes one coefficient but cannot test curvature.

## Reading

- Land (1968), [Calculation of Imbibition Relative Permeability for Two- and Three-Phase Flow From Rock Properties](https://doi.org/10.2118/1942-PA).
- Ni et al. (2019), [Coreflooding data on nine sandstone cores](https://doi.org/10.1016/j.dib.2019.104249).
- Krevor et al. (2012), [sandstone trapping and flow](https://doi.org/10.1029/2011WR010859).
