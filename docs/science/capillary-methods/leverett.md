# Leverett J scaling

[Русская версия](ru/leverett.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

Can a common pressure scale explain differences among plugs of one rock type? Permeability divided by porosity has dimensions of area. Using its square root as a characteristic length gives the dimensionless wettability-adjusted convention

$$
J(S_w)=\frac{P\sqrt{k/\phi}}{\sigma\cos\theta},\qquad
P=J\sigma\cos\theta\sqrt{\phi/k}.
$$

Use absolute $k>0$ in m², porosity fraction $0<\phi<1$, interfacial tension $\sigma>0$ in N/m and angle through wetting water with positive cosine. Some sources absorb the cosine into J. Do not transfer coefficients across conventions.

Group compatible drainage curves by lithology, wetting, stress and pore geometry. Transform each measured point, interpolate J at common saturations within overlap and summarize across plugs with a median and spread. For a new plug transform its pressure to J and invert the group curve. Using effective saturation instead requires an independent endpoint prediction.

## Worked construction · synthetic

Plug A has $k=2\times10^{-13}$ m², $\phi=0.20$, $\sigma=0.030$ N/m and $\theta=0^\circ$. Its length scale is 1 µm. Pressures 15, 30 and 60 kPa at $S_w=0.8,0.6,0.4$ give J values 0.5, 1 and 2.

Plug B has one quarter the permeability and otherwise identical inputs. Its length scale halves. The predicted pressures double to 30, 60 and 120 kPa. An observation of 70 kPa at 0.6 gives a pressure residual of −10 kPa.

## Practice

1. Reproduce the comparison logic in [Mesaverde](studies.md#mesaverde), Fig. 6, only where the required rock and fluid data are matched.
2. Plot residuals versus $k$ and rock type. Persistent offsets challenge pooling. Compare a [piecewise curve](piecewise-j.md) with the same groups. Near 90° this scaling is unstable.

## Reading

- Leverett (1941), [Capillary Behavior in Porous Solids](https://doi.org/10.2118/941152-G).
- [Mesaverde comparison](https://doi.org/10.1007/s13202-018-0594-5), Fig. 6.
