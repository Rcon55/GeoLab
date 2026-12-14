# Durner multimodal retention

[Русская версия](ru/durner.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

Two pore populations can drain over different pressure bands. Superpose two [van Genuchten](van-genuchten.md) components on one effective saturation scale,

$$
s=w[1+(\alpha_1P)^{n_1}]^{-m_1}+(1-w)[1+(\alpha_2P)^{n_2}]^{-m_2}.
$$

Use $0<w<1$, $\alpha_1>\alpha_2>0$ in inverse pressure, $n_i>1$ and $m_i=1-1/n_i$. The first component drains earlier. Sort scales to avoid swapping labels. Fit the single-component curve first. Initialize scales near two peaks of saturation loss per log pressure and the first weight from the early drop. Fit jointly from multiple starts. Invert numerically by bracketing over measured support.

Weights describe contributions to drainable volume. Interpreting them as fracture and matrix porosities requires independent imaging or geological evidence.

## Worked construction · synthetic

Suppose two knees near 5 and 50 kPa with about 40% early loss. Try $w=0.4$, scales 0.2 and 0.02 kPa⁻¹, both $n_i=2$. At 10 kPa the components are 0.4472 and 0.9806. The mixture gives $s=0.7672$, hence $S_w=0.8138$ for endpoints 0.2 and 1. At zero pressure the weighted sum is 1.

## Practice

1. On [Hohenbrink data](studies.md#retention) compare one and two modes. Repeat after removing a narrow intermediate pressure band and report how much the weight changes.
2. Set the two component parameters equal. Every weight gives the same prediction, showing why a second mode can be unidentifiable.

## Reading

- Durner (1994), [Hydraulic conductivity estimation for soils with heterogeneous pore structure](https://doi.org/10.1029/93WR02676).
- [Direct fits of unimodal and bimodal models](https://www.mdpi.com/2073-4441/12/3/900), Water (2020).
