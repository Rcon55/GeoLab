"""Total and effective porosity from density, sonic and neutron logs.

Three methods share one contract: density, the Wyllie time-average equation for sonic, and the
mean of density and neutron porosity. Inputs are in SI units, porosity and shale volume are
fractions. Research model: equations and limits are described in docs/science/log-porosity.md.
Only the standard library is used, so the same file runs in native Python and in the browser.
"""

from collections.abc import Callable, Mapping
from math import isfinite
from typing import Any

FORMULA_VERSION = "log-porosity-1"
#: Curves that every method reads.
METHODS = {
    "density": ("density",),
    "sonic": ("slowness",),
    "density_neutron": ("density", "neutron"),
}


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        return None
    return float(value)


def _positive(value: Any, name: str) -> float:
    number = _number(value)
    if number is None or number <= 0:
        raise ValueError(f"{name} must be a positive number.")
    return number


def density_porosity(density: float, matrix: float, fluid: float) -> float:
    """Return the share of fluid in a mixture of matrix and fluid. It may leave the range 0-1."""
    if _positive(matrix, "Matrix density") <= _positive(fluid, "Fluid density"):
        raise ValueError("Matrix density must be above fluid density.")
    return (matrix - density) / (matrix - fluid)


def sonic_porosity(slowness: float, matrix: float, fluid: float, compaction: float = 1.0) -> float:
    """Return porosity by the Wyllie equation. ``compaction`` is 1 for compacted rock."""
    if _positive(fluid, "Fluid slowness") <= _positive(matrix, "Matrix slowness"):
        raise ValueError("Fluid slowness must be above matrix slowness.")
    if (_number(compaction) or 0) < 1:
        raise ValueError("Compaction factor must be 1 or more.")
    return (slowness - matrix) / (fluid - matrix) / compaction


def percentile(values: list[float], share: float) -> float:
    """Return a percentile of sorted values with linear interpolation between neighbors."""
    place = share * (len(values) - 1)
    low = int(place)
    high = min(low + 1, len(values) - 1)
    return values[low] + (values[high] - values[low]) * (place - low)


def _summary(values: list[float | None]) -> dict[str, float] | None:
    known = sorted(value for value in values if value is not None)
    if not known:
        return None
    return {
        "p10": percentile(known, 0.1),
        "median": percentile(known, 0.5),
        "p90": percentile(known, 0.9),
    }


def _curve(data: Mapping[str, Any], name: str, count: int | None = None) -> list[float | None]:
    values = [_number(value) for value in data.get(name) or ()]
    if not values:
        raise ValueError(f"The curve is missing: {name}.")
    if count is not None and len(values) != count:
        raise ValueError("Curves must have the same number of depths.")
    return values


def run(data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None) -> dict[str, Any]:
    """Calculate both porosities for every depth in the order of the input.

    ``parameters`` holds the values of matrix, fluid and shale that the method needs. Without
    ``shaleVolume`` effective porosity equals total porosity. Every depth gets a value or one
    reason for each porosity. Values outside the open range 0-1 are not replaced.
    """
    method, given = data.get("method"), data.get("parameters") or {}
    if method not in METHODS:
        raise ValueError("Unknown method of porosity.")
    names = METHODS[method]
    first = _curve(data, names[0])
    curves = [first, *(_curve(data, name, len(first)) for name in names[1:])]
    shaly = data.get("shaleVolume") is not None
    volumes = _curve(data, "shaleVolume", len(first)) if shaly else [0.0] * len(first)

    parts: list[Callable[[float], float]] = []
    shale: list[float] = []
    if "density" in names:
        matrix, fluid = given.get("matrixDensity"), given.get("fluidDensity")
        parts.append(lambda value: density_porosity(value, matrix, fluid))
        if shaly:
            shale.append(parts[-1](_positive(given.get("shaleDensity"), "Shale density")))
    if "slowness" in names:
        rock, water = given.get("matrixSlowness"), given.get("fluidSlowness")
        compaction = given.get("compaction", 1.0)
        parts.append(lambda value: sonic_porosity(value, rock, water, compaction))
        if shaly:
            shale.append(parts[-1](_positive(given.get("shaleSlowness"), "Shale slowness")))
    if "neutron" in names:
        parts.append(lambda value: value)
        if shaly:
            neutron = _number(given.get("shaleNeutron"))
            if neutron is None or not 0 <= neutron <= 1:
                raise ValueError("Neutron porosity of shale must be from 0 to 1.")
            shale.append(neutron)
    # Parameters are checked even when the first readings are missing.
    for part in parts:
        part(1.0)
    correction = sum(shale) / len(parts)

    total: list[float | None] = []
    effective: list[float | None] = []
    reasons: dict[str, dict[str, int]] = {"total": {}, "effective": {}}

    def skip(kind: str, reason: str) -> None:
        reasons[kind][reason] = reasons[kind].get(reason, 0) + 1

    for index, volume in enumerate(volumes):
        readings = [curve[index] for curve in curves]
        reason = next(
            (
                f"missing_{name}"
                for name, value in zip(names, readings, strict=True)
                if value is None
            ),
            None,
        )
        value = 0.0
        if reason is None:
            value = sum(part(item) for part, item in zip(parts, readings, strict=True)) / len(parts)
            if value <= 0:
                reason = "not_positive"
            elif value >= 1:
                reason = "not_below_one"
        if reason is not None:
            total.append(None)
            effective.append(None)
            skip("total", reason)
            skip("effective", reason)
            continue
        total.append(value)
        if volume is None or not 0 <= volume <= 1:
            effective.append(None)
            skip("effective", "missing_shale_volume" if volume is None else "wrong_shale_volume")
            continue
        clean = value - volume * correction
        if 0 < clean < 1:
            effective.append(clean)
        else:
            effective.append(None)
            skip("effective", "not_positive" if clean <= 0 else "not_below_one")
    if all(value is None for value in total):
        raise ValueError("No depth of the interval has porosity.")
    return {
        "version": FORMULA_VERSION,
        "method": method,
        "shaleCorrected": shaly,
        "total": total,
        "effective": effective,
        "used": {
            "total": sum(value is not None for value in total),
            "effective": sum(value is not None for value in effective),
        },
        "excludedCounts": reasons,
        "summary": {"total": _summary(total), "effective": _summary(effective)},
    }
