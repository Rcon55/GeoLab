# Killough scanning curves after reversal

[Русская версия](ru/killough.md)

[Handbook and notation](README.md) · [Public studies](studies.md)

A plug partly drained before imbibition generally follows an intermediate path. Fit bounding drainage $P_d(S_w)$ and imbibition $P_i(S_w)$ curves with compatible pressure sign and saturation basis. Store the water fraction $S_r$ at the drainage-to-imbibition reversal and specify a reachable upper fraction $S_m>S_r$. One Killough-style pressure interpolation for this first return uses

$$
x=S_w-S_r,\quad D=S_m-S_r,\quad f=\frac{D+\epsilon}{D}\frac{x}{x+\epsilon},
$$

$$
P_{\rm scan}=(1-f)P_d(S_w)+fP_i(S_w).
$$

Here $0\le x\le D$ and $\epsilon>0$ is in saturation fraction units. Both bounds must exist over this interval. At reversal the path starts on drainage. At $S_m$ it reaches imbibition. Smaller $\epsilon$ moves it toward imbibition faster. Fit it to interior return points with known reversals. A [Land endpoint](land.md) may inform $S_m$ on a compatible basis but does not determine curvature.

Check that the return stays inside the envelope and is monotone when physical. Retain reversal order. Nested loops, crossing bounds and a return starting off the drainage bound need additional history rules.

## Worked construction · synthetic

Let $S_r=0.40,S_m=0.80$. At 0.60, bounding pressures are 30 and 10 kPa and a scan gives 15 kPa. Hence $f=(30-15)/(30-10)=0.75$. With $D=0.40,x=0.20$, solve $\epsilon=Dx(1-f)/(fD-x)=0.20$. At 0.50 the weight is 0.5. For bounds 40 and 20 kPa this predicts 30 kPa.

## Practice

1. Compare the predicted weight at 0.60 with the linear limit $x/D=0.5$. A weight outside the allowable range calls for reviewing the bounds.
2. Inspect [GFZ cycles](studies.md#sandstone) for partial reversals. A single pair of bounding branches cannot independently test a scanning law. Use the published simulation example below if no intermediate return is available.

## Reading

- Killough (1976), [Reservoir Simulation With History-Dependent Saturation Functions](https://doi.org/10.2118/5106-PA).
- [Energy & Fuels simulation example](https://doi.org/10.1021/acs.energyfuels.6c00987), Eqs. 7–8 and Fig. 1.
