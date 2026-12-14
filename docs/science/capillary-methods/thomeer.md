# Thomeer hyperbola for mercury intrusion

[Русская версия](ru/thomeer.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

Fit cumulative corrected mercury volume divided by sample **bulk** volume, $B$. If the instrument reports intruded pore fraction $S_{Hg}$, then $B=\phi S_{Hg}$ only for a matched pore basis. For displacement pressure $P_d>0$, limiting accessible fraction $0<B_\infty\le\phi$ and dimensionless shape $G>0$, use the natural-log convention

$$
B=0\ (P\le P_d),\qquad B=B_\infty\exp[-G/\ln(P/P_d)]\ (P>P_d).
$$

Larger $G$ delays filling at a fixed pressure ratio. On log–log axes the product $\ln(B_\infty/B)\ln(P/P_d)$ is constant. A product of two decimal logs has a constant smaller by $(\ln10)^2$. Check both bases and any percent units before copying parameters.

Estimate onset after [closure review](washburn.md). Initialize the asymptote from accessible porosity. Estimate $G$ at several interior points and refine all three against cumulative volumes. Do not force a finite final observation to equal the asymptote.

## Worked construction · synthetic

Let $\phi=0.20$, $B_\infty=0.16$ and $P_d=100$ kPa. At $P=eP_d$ observe $B=0.08$. Then $G=\ln2$. At $P=e^2P_d$ the prediction is $0.16/\sqrt2=0.11314$ of bulk volume or 0.5657 of pore volume. Even at infinite pressure the implied intruded pore fraction approaches 0.8.

## Practice

1. Inspect [Mesaverde](studies.md#mesaverde), Fig. 9. Trace the additional assumptions behind its saturation form.
2. On [Tanino intrusion](studies.md#mercury) plot inferred $G$ versus pressure. A second step may call for [multiple components](multi-thomeer.md). A wrong closure correction can also create curvature.

## Reading

- Thomeer (1960), [Introduction of a Pore Geometrical Factor Defined by the Capillary Pressure Curve](https://doi.org/10.2118/1324-G).
- [Mesaverde model comparison](https://doi.org/10.1007/s13202-018-0594-5), Eq. 9.
