# Washburn pore throats and fluid substitution

[Русская версия](ru/washburn.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

For an ideal cylindrical entrance of radius $r$, the Young–Laplace pressure jump gives a positive intrusion differential $P_{Hg}=-2\sigma_{Hg}\cos\theta_{Hg}/r$ when the angle through mercury exceeds 90°. Diameter is twice radius. The result characterizes a controlling access throat, potentially gating many larger bodies.

Review instrument blank, closure, compressibility, pressure reference and accessible pore volume before conversion. For identical geometry and comparable primary invasion, estimate a positive water-wet reservoir pressure using the angle through water,

$$
P_R=P_{Hg}\frac{\sigma_R\cos\theta_w}{-\sigma_{Hg}\cos\theta_{Hg}}.
$$

Use angles in radians in trigonometric software after converting degrees. Report assumptions about stress, wettability and fluid properties. Unknown reference pressure, a near-zero denominator or reversed wetting role invalidates this scaling. Even with valid scaling, $1-S_{Hg}$ represents uninvaded fraction only on a complete common pore basis. Calling it a water proxy requires a separate displacement analogy.

## Worked construction · synthetic

Assume a corrected differential of 1 MPa, mercury tension 0.48 N/m and angle 120°. Then $r=0.48$ µm. For 0.030 N/m and 0° through water, the pressure ratio is 0.125 and the target differential is 125 kPa. At 2 MPa the radius halves and the target pressure doubles. These round teaching values are specific to this example.

## Practice

1. Plot cumulative intrusion versus pressure for [Tanino](studies.md#mercury), then volume increments per log pressure interval versus radius. Mark the reversed horizontal order.
2. Compare closure choices with [Mesaverde](studies.md#mesaverde), Fig. 3. Stop at reported pressure if differential pressure is unresolved.

## Reading

- Washburn (1921), [The Dynamics of Capillary Flow](https://doi.org/10.1103/PhysRev.17.273).
- Purcell (1949), [Capillary Pressures — Their Measurement Using Mercury and the Calculation of Permeability Therefrom](https://doi.org/10.2118/949039-G).
