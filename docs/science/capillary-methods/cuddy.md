# Cuddy bulk-volume-water method

[Русская версия](ru/cuddy.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

This version tests whether the volume of water per bulk rock volume collapses against height. Use compatible porosity and water saturation fractions. The direct BVW power-law convention is

$$
\mathrm{BVW}=\phi S_w=a(h/h_0)^b,\qquad S_w=\frac{a}{\phi}(h/h_0)^b.
$$

With $a>0$ and typically $b<0$, fit log BVW versus log positive normalized height within a petrofacies. Check residuals against porosity, clay content and permeability. The coefficient $a$ is BVW at reference height $h_0$. Published variants using a complement or a different ordinate need their own coefficients.

Require $0<\phi<1$ and $L\phi\le\mathrm{BVW}\le U\phi$. Near zero height this form diverges. At large heights it misses nonzero irreducible water. Report validity limits per porosity.

## Worked construction · synthetic

For $h_0=10$ m and $\phi=0.20$, observations 0.60 at 10 m and 0.30 at 40 m give BVW 0.12 and 0.06. Thus $a=0.12,b=-0.5$. At 40 m a second plug with porosity 0.15 predicts $S_w=0.06/0.15=0.40$. At 10 m and porosity 0.08 the result 1.50 is physically inadmissible.

## Practice

1. Plot the synthetic points as saturation and as BVW. Explain the different trends when porosity varies.
2. Try a separate BVW fit on [Mesaverde](studies.md#mesaverde) only with verified porosity and a justified water proxy or co-registered logs. The five-model article does not supply a Cuddy calibration.

## Reading

- Cuddy, Allinson & Steele (1993), A Simple, Convincing Model for Calculating Water Saturations in Southern North Sea Gas Fields, SPWLA 34, paper H.
- Cannon, Petrophysics: A Practical Guide, ch. 8, BVW power-law convention.
- [Saturation-height comparisons in Oman](https://www.sciencedirect.com/science/article/abs/pii/S1875510015302614), check the chosen response variable.
