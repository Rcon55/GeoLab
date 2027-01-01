"""Water saturation from resistivity and porosity, and apparent resistivity of formation water.

Two equations share one contract: Archie with total porosity and Simandoux (1963) with effective
porosity, shale volume and shale resistivity. Resistivity is in ohm-metres, porosity, shale volume
and saturation are fractions. Research model: equations and limits are described in
docs/science/water-saturation.md. Only the standard library is used, so the same file runs in
native Python and in the browser.
"""

from collections.abc import Callable, Mapping
from math import isfinite, sqrt
from typing import Any

FORMULA_VERSION = "water-saturation-1"
EQUATIONS = ("archie", "simandoux")


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        return None
    return float(value)


def _positive(value: Any, name: str) -> float:
    number = _number(value)
    if number is None or number <= 0:
        raise ValueError(f"{name} must be a positive number.")
    return number


def archie(
    resistivity: float, porosity: float, water: float, a: float = 1.0, m: float = 2.0, n: float = 2
) -> float:
    """Return saturation by Archie. It may be above one and is not cut."""
    return (a * water / (porosity**m * resistivity)) ** (1 / n)


def simandoux(
    resistivity: float,
    porosity: float,
    shale_volume: float,
    shale_resistivity: float,
    water: float,
    a: float = 1.0,
    m: float = 2.0,
    n: float = 2.0,
) -> float:
    """Return the only positive root of 1/Rt = phi^m Sw^n / (a Rw) + Vsh Sw / Rsh."""
    sand = porosity**m / (a * water)
    shale = shale_volume / shale_resistivity
    measured = 1 / resistivity
    if n == 2:
        # The form without a difference of close numbers.
        return 2 * measured / (shale + sqrt(shale * shale + 4 * sand * measured))
    # The right side grows with saturation, and shale only makes the root smaller than Archie's.
    low, high = 0.0, (measured / sand) ** (1 / n)
    for _ in range(200):
        middle = (low + high) / 2
        if middle in (low, high):
            break
        if sand * middle**n + shale * middle < measured:
            low = middle
        else:
            high = middle
    return (low + high) / 2


def percentile(values: list[float], share: float) -> float:
    """Return a percentile of sorted values with linear interpolation between neighbors."""
    place = share * (len(values) - 1)
    low = int(place)
    high = min(low + 1, len(values) - 1)
    return values[low] + (values[high] - values[low]) * (place - low)


def _summary(values: list[float]) -> dict[str, float]:
    known = sorted(values)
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


def _reason(
    resistivity: float | None, porosity: float | None, volume: float | None
) -> str | None:
    """Return why a depth cannot be calculated. Nothing is replaced by a small number."""
    if resistivity is None:
        return "missing_resistivity"
    if resistivity <= 0:
        return "resistivity_not_positive"
    if porosity is None:
        return "missing_porosity"
    if not 0 < porosity < 1:
        return "wrong_porosity"
    if volume is None:
        return "missing_shale_volume"
    if not 0 <= volume <= 1:
        return "wrong_shale_volume"
    return None


def apparent_water_resistivity(data: Mapping[str, Any]) -> dict[str, Any]:
    """Describe phi^m Rt / a over depths that the user calls water-bearing.

    ``shaleLimit`` keeps depths with at most this shale volume and needs ``shaleVolume``.
    The median is a suggestion and is never put into the model here.
    """
    given = data.get("parameters") or {}
    a = _positive(given.get("a"), "The factor a")
    m = _positive(given.get("m"), "The exponent m")
    resistivity = _curve(data, "resistivity")
    porosity = _curve(data, "porosity", len(resistivity))
    shaly = data.get("shaleVolume") is not None
    volumes = _curve(data, "shaleVolume", len(resistivity)) if shaly else [0.0] * len(resistivity)
    limit = _number(data.get("shaleLimit")) if shaly else 1.0
    if limit is None or not 0 <= limit <= 1:
        raise ValueError("The limit of shale volume must be from 0 to 1.")
    values: list[float] = []
    shale = 0
    for rt, phi, volume in zip(resistivity, porosity, volumes, strict=True):
        if _reason(rt, phi, volume) is not None:
            continue
        if volume > limit:
            shale += 1
        else:
            values.append(phi**m * rt / a)
    if not values:
        raise ValueError("No depth of the water-bearing interval fits the limit of shale volume.")
    return {
        "version": FORMULA_VERSION,
        "used": len(values),
        "aboveShaleLimit": shale,
        "unusable": len(resistivity) - len(values) - shale,
        "summary": _summary(values),
    }


def run(data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None) -> dict[str, Any]:
    """Calculate saturation for every depth in the order of the input.

    ``task`` set to ``water`` describes apparent water resistivity instead. Every depth gets a
    value or one reason. Saturation above one is kept and counted.
    """
    if data.get("task") == "water":
        return apparent_water_resistivity(data)
    equation, given = data.get("equation"), data.get("parameters") or {}
    if equation not in EQUATIONS:
        raise ValueError("Unknown equation of water saturation.")
    a = _positive(given.get("a"), "The factor a")
    m = _positive(given.get("m"), "The exponent m")
    n = _positive(given.get("n"), "The exponent n")
    water = _positive(given.get("waterResistivity"), "Water resistivity")
    resistivity = _curve(data, "resistivity")
    porosity = _curve(data, "porosity", len(resistivity))
    shaly = equation == "simandoux"
    clay = _positive(given.get("shaleResistivity"), "Shale resistivity") if shaly else 1.0
    volumes = _curve(data, "shaleVolume", len(resistivity)) if shaly else [0.0] * len(resistivity)

    saturation: list[float | None] = []
    reasons: dict[str, int] = {}
    for rt, phi, volume in zip(resistivity, porosity, volumes, strict=True):
        reason = _reason(rt, phi, volume)
        if reason is not None:
            saturation.append(None)
            reasons[reason] = reasons.get(reason, 0) + 1
        elif shaly:
            saturation.append(simandoux(rt, phi, volume, clay, water, a, m, n))
        else:
            saturation.append(archie(rt, phi, water, a, m, n))
    known = [value for value in saturation if value is not None]
    if not known:
        raise ValueError("No depth of the interval has resistivity and porosity.")
    return {
        "version": FORMULA_VERSION,
        "equation": equation,
        "saturation": saturation,
        "used": len(known),
        "aboveOne": sum(value > 1 for value in known),
        "excludedCounts": reasons,
        "summary": _summary(known),
    }
