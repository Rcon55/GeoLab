# Skjæveland mixed-wet capillary pressure

[Русская версия](ru/skjaeveland.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

Keep the sign $P=P_o-P_w$ across both lobes. A positive water-side term and a negative oil-side term allow a zero crossing. For two phases on a common pore basis define $S_o=1-S_w$ and

$$
x_w=\frac{S_w-S_{wr}}{1-S_{wr}},\quad x_o=\frac{S_o-S_{or}}{1-S_{or}},\qquad
P=c_w x_w^{-a_w}+c_o x_o^{-a_o}.
$$

Here $c_w>0,c_o<0$ have pressure units, both exponents are positive, residual fractions are nonnegative and sum to less than one. Each term uses its own normalization. Restrict the two-term expression to $S_{wr}<S_w<1-S_{or}$. Both terms decrease with increasing water. Solve for saturation by bracketing on the supported interval.

Fix residuals from the chosen branch, fit signed pressure by linear least squares in the coefficients at trial exponents, then refine exponents under constraints. Check the zero crossing independently. A single positive limb rarely constrains the oil term. Avoid log pressure here.

## Worked construction · synthetic

Let both residuals be 0.20 and both exponents 1. A zero at $S_w=0.50$ requires $c_o=-c_w$. At $S_w=0.40$ the normalized variables are 0.25 and 0.50. A measured +6 kPa implies $6=(4-2)c_w$, hence coefficients +3 and −3 kPa. The check at 0.60 gives −6 kPa.

## Practice

1. Compare the two terms with the curves in SPE 60900. Try fitting only the positive side and report the spread in predicted zero crossings.
2. Compare [LET](let.md) at the same interior points. This power law diverges at the residual limits. A crossing alone does not establish wettability. [Sandstone branch data](studies.md#sandstone) require a phase and sign audit before any analogy.

## Reading

- Skjæveland et al. (2000), [Capillary Pressure Correlation for Mixed-Wet Reservoirs](https://doi.org/10.2118/60900-PA).
- Kjosavik, Ringen & Skjæveland, [Relative Permeability Correlation for Mixed-Wet Reservoirs](https://ux.uis.no/~s-skj/Spe-papers/spe77328.pdf), Eq. 2.
