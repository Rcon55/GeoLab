# Skelt–Harrison saturation–height function

[Русская версия](ru/skelt-harrison.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

This smooth transition describes hydrocarbon saturation rising from a low value near the contact to a limiting fraction $A$. For $h+D>0$ use

$$
1-S_w=A\exp[-(B/(h+D))^C].
$$

Use $0<A\le1$, scale $B>0$ and shift $D$ in the same length units as height, with dimensionless shape $C>0$. At $h+D=B$ the hydrocarbon fraction reaches $A/e$. As $h+D$ approaches zero from above, $S_w$ tends to one. Positive $D$ permits hydrocarbon at the nominal FWL, which requires physical review.

Constrain FWL from pressure evidence before estimating $D$. For trial $A,D$ plot $\ln[-\ln((1-S_w)/A)]$ against $\ln((h+D)/h_0)$ on interior points. Slope is $-C$, intercept $C\ln(B/h_0)$. Refine on the original scale. FWL error and $D$ are indistinguishable from saturation alone.

## Worked construction · synthetic

Assume $A=0.8,D=0$. At 10 and 20 m suppose the normalized hydrocarbon fractions are $e^{-1}$ and $e^{-1/2}$. Thus $B=10$ m and $C=1$. Water fractions at 10, 20 and 40 m are 0.7057, 0.5148 and 0.3770. The asymptote is 0.20.

## Practice

1. Compare with [Mesaverde](studies.md#mesaverde), Fig. 7. Identify the height range that constrains the bend.
2. Fit a zero-shift curve first, then allow a shift within independent datum uncertainty. Compare held-out wells with [Lambda](lambda.md).

## Reading

- Skelt & Harrison (1995), An Integrated Approach to Saturation Height Analysis, SPWLA 36.
- [Mesaverde example](https://doi.org/10.1007/s13202-018-0594-5), Eq. 6 and Fig. 7.
