# Kosugi lognormal retention

[Русская версия](ru/kosugi.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

If volume-weighted effective radii are lognormally distributed and pressure scales inversely with radius, drainage corresponds to a normal survival curve in log pressure. Use the two-parameter, zero-entry variant,

$$
s=1-\Phi\left(\frac{\ln(P/P_m)}{b}\right),\qquad P=P_m\exp[b\,\Phi^{-1}(1-s)].
$$

Here $\Phi$ is the standard normal CDF, $P_m>0$ the median pressure, and $b>0$ the standard deviation in natural-log space. Set $s(0)=1$ by continuity. Fit $\ln(P/P_0)$ versus normal quantiles of $1-s$ on interior points to initialize, then minimize saturation errors. Endpoints have infinite quantiles. A broad curve can reflect connectivity as well as a wide radius distribution.

## Worked construction · synthetic

Suppose $s=0.50$ at 20 kPa and 0.15866 at 40 kPa. The respective quantiles are 0 and approximately 1. Thus $P_m=20$ kPa and $b=\ln2$. At 10 kPa the quantile is −1 and $s=0.84134$. With $L=0.2,U=1$, predicted $S_w=0.8731$.

## Practice

1. Check whether $s(P_m/2)+s(2P_m)=1$ in a [retention series](studies.md#retention). Systematic asymmetry challenges the single lognormal assumption.
2. Compare with [van Genuchten](van-genuchten.md) using fixed common endpoints. Compare the tails separately from the central knee.

## Reading

- Kosugi (1996), [Lognormal Distribution Model for Unsaturated Soil Hydraulic Properties](https://doi.org/10.1029/96WR01776).
- [Comparison of unimodal and bimodal retention fits](https://www.mdpi.com/2073-4441/12/3/900), Water (2020).
