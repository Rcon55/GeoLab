# Tabulated drainage curves

[Русская версия](ru/table.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

A table provides a baseline when a parametric knee is hard to justify. Inspect acquisition order before selecting a monotone branch. For distinct adjacent pressures bracketing the query, set

$$
t=\frac{x(P)-x(P_i)}{x(P_{i+1})-x(P_i)},\qquad S(P)=(1-t)S_i+tS_{i+1}.
$$

Choose $x=P$ or $x=\ln(P/P_0)$ with positive reference $P_0$ and positive pressures. Record that choice. Use a linear segment to zero only if declared. Conflicting repeat pressures need a replicate or history decision. Preserve plateaus. The inverse of a plateau is an interval. Return outside support beyond the end knots. Shape-preserving cubic interpolation is an alternative for sufficiently sampled smooth curves.

## Worked construction · synthetic

Use the [synthetic CSV](../../../datasets/synthetic/capillary_points.csv), experiment exp-001. For teaching assume one drainage path with positive pressure difference. The two rows bracketing 30 kPa have 10 kPa at 0.8 and 50 kPa at 0.5. Linear pressure gives $t=0.5$ and $S_w=0.65$. Log pressure gives $t=\ln3/\ln5$ and $S_w=0.5952$. The 0.0548 difference comes entirely from interpolation.

## Practice

1. Hide 50 kPa and interpolate between 10 and 100 kPa in linear pressure. Prediction 0.5778 exceeds the recorded 0.50 by 0.0778.
2. Repeat on one [GFZ branch](studies.md#sandstone). Compare errors near the knee and tail. Do not infer transfer to a second rock from this test.

## Reading

- Fritsch & Carlson (1980), [Monotone Piecewise Cubic Interpolation](https://doi.org/10.1137/0717021).
- Kummerow & Spangenberg, [paired sandstone experiments](https://doi.org/10.5880/GFZ.KHAG.2025.005).
