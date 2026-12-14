# Hassler–Brunner centrifuge inversion

[Русская версия](ru/centrifuge.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

A centrifuge often reports expelled volume. Convert cumulative production to mean water saturation $\bar S$ using initial saturation and calibrated pore volume. A radial plug spanning inner radius $r_i$ to outer radius $r_o$ experiences different pressures along its length. For constant positive density difference, equilibrium and zero outlet pressure difference,

$$
P_i=\tfrac12\Delta\rho\,\omega^2(r_o^2-r_i^2),\qquad \omega=2\pi\,\mathrm{rpm}/60.
$$

Under the short-core approximation, pressure varies nearly linearly and pore volume per length is uniform. Then $P_i\bar S\approx\int_0^{P_i}S(P)\,dP$. Differentiate the product to estimate local inlet saturation. A finite secant gives the **interval mean**, not an exact endpoint. For long plugs, fit a forward model integrating local saturation over the actual radial pressure profile.

## Worked construction · synthetic

Take $\Delta\rho=200$ kg/m³, radii 0.19 and 0.20 m and $\omega=200$ rad/s. Inlet pressure is 15.6 kPa. At $\omega=200\sqrt2$ it is 31.2 kPa. Let measured means be 0.90 and 0.75. The interval estimate is $(31.2\times0.75-15.6\times0.90)/15.6=0.60$. Integrating interval means 0.90 and 0.60 over equal pressure widths recovers 0.75.

## Practice

1. Increase the second mean by 0.01. The interval estimate rises by 0.02. Test closer speeds to see derivative noise grow.
2. Compare inversions in the [SCA survey](https://www.jgmaas.com/SCA/1997/SCA1997-14.pdf). Verify equilibration and end boundary before attributing nonphysical estimates to rock. No raw speed series is assumed for the mercury datasets.

## Reading

- Hassler & Brunner (1945), Measurement of Capillary Pressures in Small Core Samples, Transactions of the AIME 160, 114–123.
- [SCA 1997-14, Centrifuge Data Analysis Techniques](https://www.jgmaas.com/SCA/1997/SCA1997-14.pdf), assumptions and comparison.
- [Integral inversion in tight sandstone](https://www.sciencedirect.com/science/article/pii/S1995822621001084).
