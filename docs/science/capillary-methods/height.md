# From free-water level to capillary pressure

[Русская версия](ru/height.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

At static equilibrium the pressure gradient in each phase is its density times gravity in the downward direction. Subtract the gradients starting where the phase pressures agree. With elevation $h$ positive upward from that free-water level (FWL),

$$
P_{hc}-P_w=(\rho_w-\rho_{hc})gh,\qquad h_e=P_e/[(\rho_w-\rho_{hc})g].
$$

Use a common vertical datum. For depths positive down, subtract sample depth from FWL depth. A log-defined contact can sit above FWL because displacement requires entry pressure $P_e$. Obtain a saturation curve for the same rock and reservoir fluids independently, then evaluate it at the calculated pressure. For varying densities integrate their difference along elevation. Flow gradients, disconnected phases and tilted contacts require separate evidence. Equal densities make the inverse undefined.

## Worked construction · synthetic

Let FWL depth be 2020 m, sample depth 2000 m, densities 1000 and 800 kg/m³ and $g=9.81$ m/s². The gradient difference is 1962 Pa/m. The sample sees 39.24 kPa. Entry at 19.62 kPa occurs 10 m above FWL.

With [Brooks–Corey](brooks-corey.md), $\lambda=1,L=0.2,U=1$, predicted water fractions at 0, 10, 20 and 40 m are 1, 1, 0.60 and 0.40. Move FWL down by 5 m. The same sample now has $h=25$ m and $S_w=0.52$.

## Practice

1. Follow the [local notebook](../../../research/notebooks/hydrostatic-capillary-pressure.ipynb) through pressure calculation. Keep its chosen gravity when checking arithmetic.
2. Inspect the [Mesaverde study](studies.md#mesaverde), Fig. 10. Explain why a depth shift could resemble a model bias. Negative height yields signed pressure outside this drainage example.

## Reading

- Leverett (1941), [Capillary Behavior in Porous Solids](https://doi.org/10.2118/941152-G).
- [Mesaverde saturation-height comparison](https://doi.org/10.1007/s13202-018-0594-5), conversion and well profiles.
