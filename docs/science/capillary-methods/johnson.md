# Johnson permeability averaging

[Русская версия](ru/johnson.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

At several common desaturation pressures plot log saturation against log absolute permeability for plugs of one facies. Roughly parallel straight lines suggest that the main permeability effect is a shared slope. An explicit pressure-slice implementation of this idea is

$$
\ln S_w=b_j-A\ln(k/k_0),\quad P=P_j .
$$

Here $k_0>0$ is fixed and $A$ is dimensionless. Use positive fractions and matched permeability at comparable stress. Fit all slices with a common slope, estimate the individual intercepts and interpolate them against log pressure. This tabulated variant leaves the intercept function flexible. A parametric variant uses $b(P)=b_\infty+B(P/P_0)^{-c}$ with positive $B,c$.

Restrict to overlapping pressure and permeability ranges. Reject impossible saturation and investigate crossing lines. The model provides no automatic entry plateau. Changing percent to fraction shifts the intercept.

## Worked construction · synthetic

Use $k_0=10$ mD. At 20 kPa the 10 and 100 mD plugs give 0.8 and 0.4. At 80 kPa they give 0.4 and 0.2. Both yield $A=\ln2/\ln10=0.3010$. Intercepts are $\ln0.8$ and $\ln0.4$. At 40 kPa and $k=31.62$ mD, log interpolation gives $\sqrt{0.8\times0.4}/\sqrt2=0.40$.

## Practice

1. In [Mesaverde](studies.md#mesaverde) first audit plug links. If only a reported wetting fraction is supported, label the response accordingly and restrict the exercise to laboratory pressure slices.
2. Compare against [Leverett](leverett.md) on the same plugs. Plot slope versus pressure before imposing a common slope.

## Reading

- Johnson (1987), Permeability averaged capillary data, SPWLA 28, paper EE.
- [Saturation Height Methods and Their Impact on Volumetric Hydrocarbon in Place Estimates](https://ux.uis.no/~s-skj/Svalex2004/prelim/00071326.pdf), SPE 71326.
- [Omani tight gas comparison](https://www.sciencedirect.com/science/article/abs/pii/S1875510015302614).
