# van Genuchten retention

[Русская версия](ru/van-genuchten.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

A smooth knee avoids a sharp entry discontinuity. Use positive pressure magnitude $P$ on drainage and $\alpha>0$ in inverse pressure units.

$$
s=[1+(\alpha P)^n]^{-m},\qquad P=\alpha^{-1}(s^{-1/m}-1)^{1/n}.
$$

Adopt $n>1,m=1-1/n$ here. A free $m>0$ is a different fit. At zero pressure $s=1$. For large pressure $s$ decays as $(\alpha P)^{-nm}$. A fitted scale $1/\alpha$ is not a finite entry threshold.

Estimate the negative log–log tail slope magnitude $q$ to initialize $n=1+q$. Use the pressure where $s=2^{-m}$ to initialize $1/\alpha$. Refine both on the full curve, testing alternative endpoints. If data use positive suction head $H$, $P=\rho g H$ for negligible gas density and $\alpha_P=\alpha_H/(\rho g)$ in consistent length units.

## Worked construction · synthetic

For $L=0.20,U=1$, suppose the tail suggests $q=1$. Then $n=2,m=0.5$. An observation $S_w=0.7657$ at 20 kPa corresponds to $s\approx0.7071$. Thus $\alpha\approx0.05$ kPa⁻¹ or $5\times10^{-5}$ Pa⁻¹. At 40 kPa, $S_w=0.2+0.8/\sqrt5=0.5578$. Inverting at $s=0.5$ gives 34.64 kPa.

## Practice

1. Reconstruct one [Hohenbrink curve](studies.md#retention) with its own water-content endpoints. Compare joint and retention-only calibration.
2. Inspect [DaRUS](studies.md#darus) before adopting its parameter convention. A broad plateau with abrupt entry may favor [Brooks–Corey](brooks-corey.md).

## Reading

- van Genuchten (1980), [A Closed-form Equation for Predicting the Hydraulic Conductivity of Unsaturated Soils](https://doi.org/10.2136/sssaj1980.03615995004400050002x).
- Hohenbrink et al. (2023), [measured curves and fitted models](https://essd.copernicus.org/articles/15/4417/2023/).
