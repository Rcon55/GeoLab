# Fractal scaling of a mercury intrusion interval

[Русская версия](ru/fractal.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

This diagnostic asks whether the remaining accessible fraction follows a power law over a **finite** pressure interval. Under a cumulative pore count proportional to $r^{-D}$, similar pore volumes proportional to $r^3$, negligible lower radius cutoff and $r\propto1/P$, the integrated volume below radius $r$ scales as $r^{3-D}$. Thus

$$
R=1-B/B_\infty,\qquad \ln R=a+(D-3)\ln(P/P_0).
$$

Use corrected intrusion and independently justified accessible volume. Identify linear intervals on positive pressure with $0<R\le1$. Estimate slope and add 3. For the common three-dimensional teaching case $2<D<3$ check for slopes between −1 and 0. Other surface or differential formulations have different exponents. The slope alone cannot prove fractal geometry.

Compare a single slope with continuous segmented lines. Record pressure bounds, number of observations and changes under alternative breakpoints. Exclude closure and unresolved high-pressure compression from interpretation.

## Worked construction · synthetic

At 0.1, 0.4 and 1.6 MPa let $B_\infty=0.20$ and $B=0.04,0.12,0.16$. Remaining fractions are 0.8, 0.4, 0.2. The slope is $\ln(0.5)/\ln4=-0.5$, so $D=2.5$. The model predicts $R=0.2828$ at 0.8 MPa. Three points illustrate arithmetic only.

## Practice

1. Use [Tanino](studies.md#mercury) to test the stability of a breakpoint. Shift the assumed asymptote and report the change in the tail slope.
2. Compare with [Brooks–Corey](brooks-corey.md). The two exponents satisfy $\lambda=3-D$ only for the same normalized remaining fraction and power-law interval.

## Reading

- [Determining the segmentation point for calculating the fractal dimension from mercury injection capillary pressure curves in tight sandstone](https://academic.oup.com/jge/article/15/4/1350/5204316).
- [Full-range pore structure and fractal characteristics](https://www.mdpi.com/2075-163X/13/5/587), Minerals (2023).
