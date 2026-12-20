# LET capillary pressure correlation

[Русская версия](ru/let.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

LET uses bounded rational functions to control the two ends and the middle of a curve. For an oil–water imbibition branch let $s=(S_w-S_{wi})/(1-S_{wi}-S_{or})$ and define

$$
F(x;L,E,T)=\frac{x^L}{x^L+E(1-x)^T},
$$

$$
P=P_t+(P_s-P_t)F(1-s;L_s,E_s,T_s)+(P_f-P_t)F(s;L_f,E_f,T_f).
$$

All shape parameters are positive and dimensionless. Here L denotes an exponent. Use $P=P_o-P_w$ with spontaneous-side endpoint $P_s\ge0$, transition parameter $P_f<P_t\le0$ and forced endpoint $P_f$. The two terms yield $P_s$ at zero and $P_f$ at one. $P_t$ need not equal the observed zero crossing. Other branches have different definitions.

Estimate endpoints and zero crossing from one measured path. Start with unit exponents. Constrain a shape parameter with the observed zero and release others only if supported by curvature. Check monotonicity and uncertainty under repeated starts. These coefficients are specific to pressure.

## Worked construction · synthetic

Let $P_s=30,P_t=0,P_f=-10$ kPa, all exponents 1 and $E_f=1$. At $s=0.5$ a zero requires $30/(1+E_s)=5$, giving $E_s=5$. At $s=0.25$, $F(0.75;1,5,1)=0.375$ and the forced function is 0.25. Thus $P=8.75$ kPa.

## Practice

1. Plot the synthetic branch at increments of 0.05 and compare with $E_s=1$. The latter gives a straight line crossing at 0.75.
2. Inspect SCA 2008-08, Figs. 5–8 and Appendix B. Compare signed data with [Skjæveland](skjaeveland.md). A single fitted branch does not prescribe subsequent reversals.

## Reading

- Lomeland & Ebeltoft (2008), [A New Versatile Capillary Pressure Correlation](https://www.jgmaas.com/SCA/2008/SCA2008-08.pdf), Appendix B.
- Skjæveland et al. (2000), [mixed-wet correlation](https://doi.org/10.2118/60900-PA).
