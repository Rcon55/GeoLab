# Multiple Thomeer pore systems

[Русская версия](ru/multi-thomeer.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

A resolved early intrusion followed by a second rise may indicate two access populations. Sum [Thomeer](thomeer.md) contributions on the **same bulk-volume denominator**,

$$
B(P)=\sum_{i:P>P_{d,i}} B_{\infty,i}\exp[-G_i/\ln(P/P_{d,i})].
$$

All amplitudes, pressures and shapes are positive. Order displacement pressures and constrain the sum of amplitudes to compatible porosity. An empty sum gives zero. Bracket the first onset and estimate the first amplitude from a shoulder. Inspect residual intrusion to initialize the second onset, then jointly refit the cumulative curve. Compare one and two systems under identical closure corrections. Derivatives help locate features but amplify noise.

A pore body accessed through a small throat can masquerade as a separate population. Overlapping components can trade volume with little change in total fit. Report the range of acceptable decompositions.

## Worked construction · synthetic

Take $\phi=0.20$, limiting bulk fractions 0.12 and 0.06, thresholds 10 and 100 kPa and both $G_i=\ln2$. At $10e$ kPa only the first contributes 0.06. At $100e$ kPa the first contributes $0.12\exp[-\ln2/(1+\ln10)]\approx0.0973$ and the second 0.03. The total is about 0.1273 of bulk or 0.6364 of pore volume.

## Practice

1. Follow the [Arab-D workflow](studies.md#mercury) from fitted parameters to a composite curve. Verify logarithm and volume conventions before comparing.
2. Test one limestone and one sandstone from Tanino. Omit the highest pressure decade and assess whether the second amplitude remains constrained.

## Reading

- Thomeer (1960), [single-system basis](https://doi.org/10.2118/1324-G).
- Clerke et al. (2008), Application of Thomeer hyperbolas to decode the pore systems, facies and reservoir properties of the Upper Jurassic Arab D limestone, GeoArabia 13(4), 113–160.
- [Arab-D notebook examples](https://github.com/Philliec459/NEW-Carbonate-Characterization-Workflow-Jupiter-Notebook-Modules-with-Clerke-Arab-D-Calibration-Data).
