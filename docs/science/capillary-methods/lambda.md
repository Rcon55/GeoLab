# Lambda saturation–height function

[Русская версия](ru/lambda.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

This chapter uses the shifted power law in the Mesaverde comparison. The name Lambda also occurs in pore-size models. Specify the actual equation when comparing fits. For positive height $h$ above the [FWL](height.md),

$$
S_w=B+A(h/h_0)^{-\lambda}.
$$

Choose reference height $h_0>0$. $B$ is the asymptotic water fraction, $A>0$ the excess at $h_0$ and $\lambda>0$ the decay exponent. For fixed $0\le B<U$, regress $\ln(S_w-B)$ on $\ln(h/h_0)$. Profile $B$ and refine on observed saturations. A short column rarely constrains the asymptote.

The expression diverges at zero. Its intersection with $U$ is $h_e=h_0[A/(U-B)]^{1/\lambda}$. An explicitly declared full-water plateau below that height produces a [Brooks–Corey](brooks-corey.md) equivalent for constant density contrast and $U=1$. Without that extension, restrict the fit to its physical domain.

## Worked construction · synthetic

Suppose $B=0.20$ from independent evidence and $h_0=10$ m. At 10 and 40 m let $S_w=0.60,0.40$. Then $A=0.40$ and $\lambda=\ln2/\ln4=0.5$. At 90 m the prediction is 0.3333. With $U=1$, $h_e=2.5$ m. At 1 m the unextended result exceeds one.

## Practice

1. Follow [Mesaverde](studies.md#mesaverde), Figs. 8 and 10. Compare laboratory-derived profiles with the independent log interpretation.
2. Repeat with $B=0.30$. The inferred exponent becomes $\ln3/\ln4=0.7925$. Which additional heights would discriminate between the fits?

## Reading

- Wiltgen, Le Calvez & Owen (2003), Methods of Saturation Modeling Using Capillary Pressure Averaging and Pseudos, SPWLA 44.
- [Mesaverde example](https://doi.org/10.1007/s13202-018-0594-5), Eqs. 7–8. A property-dependent exponent needs a separate multi-plug calibration.
