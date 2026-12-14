# Piecewise Leverett J

[Русская версия](ru/piecewise-j.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

This teaching variant represents a [scaled drainage curve](leverett.md) with straight segments between knots in $(\ln J,S_w)$. It avoids fitting one exponent across a changing slope. It is an interpolation choice, without a unique industry coefficient set.

Choose strictly increasing positive $J_i$ in common training support. Interpolate each plug to those knots and take the median at each. Review reversals and changing plug coverage before accepting nonincreasing $S_i$. For a query in segment $i$ use

$$
S_w=S_i+(S_{i+1}-S_i)\frac{\ln(J/J_i)}{\ln(J_{i+1}/J_i)}.
$$

At a knot both neighboring expressions agree. An inverse on a flat segment returns a range. Keep any entry plateau as a separate declared rule. Zero J has no log. Outside the knots report unsupported pressure.

## Worked construction · synthetic

At J of 0.5, 1 and 4, three plugs yield saturation triples (0.92, 0.68, 0.32), (0.90, 0.70, 0.30) and (0.88, 0.72, 0.28). Median ordinates are 0.90, 0.70, 0.30. At J of 2 the second segment has log weight 0.5, so $S_w=0.50$. On plug A of the Leverett example this is 60 kPa.

## Practice

1. Replace the middle knot by a direct line between endpoints. At J of 1 the line predicts 0.70 too. These knots are collinear. Move the middle ordinate to 0.75 and recompute at 2 to obtain 0.525.
2. Use [Mesaverde](studies.md#mesaverde) as a proposed extension to Fig. 6. Select extra knots by grouped validation. Keep a simpler curve if the extra bend disappears on held-out plugs.

## Reading

- Leverett (1941), [scaling principle](https://doi.org/10.2118/941152-G).
- Fritsch & Carlson (1980), [monotone interpolation](https://doi.org/10.1137/0717021), a smooth alternative.
