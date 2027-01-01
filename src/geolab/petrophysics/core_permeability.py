"""Permeability of core by rock classes: their limits, lines and scatter.

Two equations share one contract. The flow zone indicator (FZI) comes from Amaefule et al. (1993).
R35, the pore throat radius at 35% mercury saturation, comes from the equation of Winland published
by Kolodzie (1980). All values are in SI units: permeability in m2, porosity as a fraction, RQI,
FZI and R35 in metres. Research model: equations and
limits are described in docs/science/core-permeability.md. Only the standard library is used, so
the same file runs in native Python and in the browser.
"""

from collections.abc import Callable, Mapping, Sequence
from functools import partial
from itertools import pairwise
from math import exp, floor, isfinite, log, log10, sqrt
from typing import Any

FORMULA_VERSION = "core-permeability-1"
MAX_LIMITS = 7
FEW_SAMPLES = 3
LINE_POINTS = 40
MICROMETRE = 1e-6
MILLIDARCY = 9.869233e-16
EQUATIONS = ("fzi", "r35")
# Winland: log R35 = 0.732 + 0.588 log k - 0.864 log phi with R35 in um, k in mD, phi in percent.
WINLAND = (0.732, 0.588, 0.864)
PERMEABILITY_KINDS = ("air", "klinkenberg", "other")


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        return None
    return float(value)


def _check(permeability: float, porosity: float) -> None:
    if not (isfinite(permeability) and permeability > 0):
        raise ValueError("Permeability must be a positive number.")
    if not (isfinite(porosity) and 0 < porosity < 1):
        raise ValueError("Porosity must be between 0 and 1.")


def rock_quality_index(permeability: float, porosity: float) -> float:
    """Return RQI = sqrt(k / phi)."""
    _check(permeability, porosity)
    return sqrt(permeability / porosity)


def normalized_porosity(porosity: float) -> float:
    """Return the ratio of pore volume to grain volume."""
    _check(1.0, porosity)
    return porosity / (1 - porosity)


def flow_zone_indicator(permeability: float, porosity: float) -> float:
    """Return FZI = RQI / phi_z."""
    return rock_quality_index(permeability, porosity) / normalized_porosity(porosity)


def permeability_from_fzi(fzi: float, porosity: float) -> float:
    """Return k = FZI^2 phi^3 / (1 - phi)^2."""
    _check(1.0, porosity)
    if not (isfinite(fzi) and fzi > 0):
        raise ValueError("FZI must be a positive number.")
    return fzi**2 * porosity**3 / (1 - porosity) ** 2


def winland_r35(permeability: float, porosity: float) -> float:
    """Return R35 by Winland. The coefficients were found for uncorrected air permeability."""
    _check(permeability, porosity)
    start, flow, pores = WINLAND
    logarithm = start + flow * log10(permeability / MILLIDARCY) - pores * log10(porosity * 100)
    return 10**logarithm * MICROMETRE


def permeability_from_r35(r35: float, porosity: float) -> float:
    """Return permeability on the line of equal R35."""
    _check(1.0, porosity)
    if not (isfinite(r35) and r35 > 0):
        raise ValueError("R35 must be a positive number.")
    start, flow, pores = WINLAND
    logarithm = (log10(r35 / MICROMETRE) - start + pores * log10(porosity * 100)) / flow
    return 10**logarithm * MILLIDARCY


def discrete_rock_type(fzi: float) -> int:
    """Return DRT = round(2 ln FZI + 10.6) with FZI in micrometres. A half goes up."""
    return floor(2 * log(fzi / MICROMETRE) + 10.6 + 0.5)


def _column(data: Mapping[str, Any], name: str, count: int) -> list[Any]:
    values = list(data.get(name) or [None] * count)
    if len(values) != count:
        raise ValueError("All columns must have the same number of rows.")
    return values


def _reason(permeability: float | None, porosity: float | None) -> str | None:
    if porosity is None:
        return "missing_porosity"
    if not 0 < porosity < 1:
        return "invalid_porosity"
    if permeability is None:
        return "missing_permeability"
    return None if permeability > 0 else "invalid_permeability"


def _measurements(data: Mapping[str, Any]) -> tuple[list[dict[str, Any]], dict[str, int], int]:
    """Return one measurement of every sample, reasons of the excluded rows and equal repeats."""
    given = data.get("rows") or {}
    names = list(given.get("sample") or ())
    count = len(names)
    wells = _column(given, "well", count)
    conditions = _column(given, "condition", count)
    porosities = _column(given, "porosity", count)
    permeabilities = _column(given, "permeability", count)
    wanted = data.get("condition")
    if wanted is None and len(set(conditions)) > 1:
        raise ValueError("Choose one test condition.")
    reasons: dict[str, int] = {}
    found: dict[tuple[Any, Any], list[dict[str, Any]]] = {}

    def leave(reason: str, rows: int = 1) -> None:
        reasons[reason] = reasons.get(reason, 0) + rows

    for row, name in enumerate(names):
        porosity, permeability = _number(porosities[row]), _number(permeabilities[row])
        if name is None or name == "":
            leave("missing_sample")
        elif wanted is not None and conditions[row] != wanted:
            leave("other_condition")
        elif (reason := _reason(permeability, porosity)) is not None:
            leave(reason)
        else:
            item = {
                "row": row,
                "sample": name,
                "well": wells[row],
                "porosity": porosity,
                "permeability": permeability,
            }
            found.setdefault((wells[row], name), []).append(item)
    used: list[dict[str, Any]] = []
    repeats = 0
    for items in found.values():
        if len({(item["porosity"], item["permeability"]) for item in items}) > 1:
            # No value is better than another one, so nothing is averaged.
            leave("conflicting_values", len(items))
        else:
            used.append(items[0])
            repeats += len(items) - 1
    if not used:
        raise ValueError("No sample has porosity and permeability that can be used.")
    return used, reasons, repeats


def _limits(values: Any) -> list[float]:
    limits = [_number(value) for value in values or ()]
    if not 1 <= len(limits) <= MAX_LIMITS:
        raise ValueError("Enter from one to seven limits.")
    if any(value is None or value <= 0 for value in limits):
        raise ValueError("Limits must be positive numbers.")
    if any(low >= high for low, high in pairwise(limits)):
        raise ValueError("Limits must go up.")
    return limits


def class_of(value: float, limits: Sequence[float]) -> int:
    """Return the number of the class from zero. A value on a limit belongs to the upper class."""
    return sum(value >= limit for limit in limits)


def _scatter(residuals: Sequence[float], parameters: int) -> dict[str, float] | None:
    """Return the standard deviation of log10 k around a line, also as a factor."""
    freedom = len(residuals) - parameters
    if freedom < 1:
        return None
    deviation = sqrt(sum(value * value for value in residuals) / freedom)
    return {"deviation": deviation, "factor": 10**deviation}


def _line(low: float, high: float, permeability: Callable[[float], float]) -> list[list[float]]:
    """Return points of a line inside the porosity of its samples and no further."""
    if not low < high:
        return []
    step = (high - low) / (LINE_POINTS - 1)
    places = [low + step * index for index in range(LINE_POINTS - 1)] + [high]
    return [[place, permeability(place)] for place in places]


def _straight_line(samples: Sequence[Mapping[str, Any]]) -> dict[str, Any] | None:
    """Fit log10 k = a + b phi to all samples by least squares."""
    porosities = [item["porosity"] for item in samples]
    logs = [log10(item["permeability"]) for item in samples]
    middle, height = sum(porosities) / len(samples), sum(logs) / len(samples)
    spread = sum((value - middle) ** 2 for value in porosities)
    if len(samples) < 3 or spread <= 1e-18:
        return None
    pairs = zip(porosities, logs, strict=True)
    slope = sum((phi - middle) * (k - height) for phi, k in pairs) / spread
    start = height - slope * middle
    residuals = [k - start - slope * phi for phi, k in zip(porosities, logs, strict=True)]
    return {
        "a": start,
        "b": slope,
        "scatter": _scatter(residuals, 2),
        "line": _line(min(porosities), max(porosities), lambda phi: 10 ** (start + slope * phi)),
    }


def preset_limits(samples: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    """Return limits between discrete rock types. More than eight classes take wider steps."""
    types = [discrete_rock_type(item["value"]) for item in samples]
    low, high, step = min(types), max(types), 1
    while (high - low) // step > MAX_LIMITS:
        step *= 2
    places = range(low + step, high + 1, step)
    return {
        "version": FORMULA_VERSION,
        "limits": [exp((place - 0.5 - 10.6) / 2) * MICROMETRE for place in places],
        "types": [low, high],
        "step": step,
    }


def _percentile(values: Sequence[float], share: float) -> float:
    """Return a percentile of sorted values with linear interpolation between neighbors."""
    place = (len(values) - 1) * share
    low = floor(place)
    high = min(low + 1, len(values) - 1)
    return values[low] + (values[high] - values[low]) * (place - low)


def permeability_curve(data: Mapping[str, Any]) -> dict[str, Any]:
    """Calculate permeability at every depth on the line of one class named by the user.

    ``mean`` is the logarithmic mean of the class, ``classPorosity`` the porosity of its samples and
    ``porosity`` the curve. Depths outside the porosity of the class are calculated and counted:
    there the line continues beyond the core it was made from.
    """
    equation, mean = data["equation"], _number(data.get("mean"))
    back = permeability_from_fzi if equation == "fzi" else permeability_from_r35
    if mean is None or mean <= 0:
        raise ValueError("The class has no samples.")
    known = [_number(value) for value in data.get("classPorosity") or ()]
    if len(known) != 2 or None in known or not 0 < known[0] <= known[1] < 1:
        raise ValueError("The class has no range of porosity.")
    low, high = known
    curve = [_number(value) for value in data.get("porosity") or ()]
    permeability: list[float | None] = []
    reasons: dict[str, int] = {}
    below = above = 0
    for value in curve:
        if value is None or not 0 < value < 1:
            reason = "missing_porosity" if value is None else "wrong_porosity"
            reasons[reason] = reasons.get(reason, 0) + 1
            permeability.append(None)
            continue
        permeability.append(back(mean, value))
        below += value < low
        above += value > high
    used = sorted(value for value in permeability if value is not None)
    if not used:
        raise ValueError("No depth has porosity between 0 and 1.")
    return {
        "version": FORMULA_VERSION,
        "equation": equation,
        "permeability": permeability,
        "used": len(used),
        "belowClass": below,
        "aboveClass": above,
        "excludedCounts": reasons,
        "summary": {
            "p10": _percentile(used, 0.1),
            "median": _percentile(used, 0.5),
            "p90": _percentile(used, 0.9),
        },
    }


def run(data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None) -> dict[str, Any]:
    """Divide samples into classes by declared limits of FZI or R35 and describe every class.

    ``equation`` is ``fzi`` or ``r35``. R35 also needs the declared ``permeabilityKind``, which the
    result repeats: nothing is converted. ``rows`` holds columns ``sample``, ``porosity``, ``permeability`` and optional ``well`` and
    ``condition``. ``task`` set to ``preset`` returns limits by discrete rock types of FZI
    instead and divides nothing, ``curve`` calculates permeability along a log for one class and
    reads the input of ``permeability_curve``. Classes are made from measured permeability, so the scatter inside a class is
    not an error of prediction.
    """
    equation, kind = data.get("equation", "fzi"), data.get("permeabilityKind")
    if equation not in EQUATIONS:
        raise ValueError("Unknown equation of permeability.")
    if data.get("task") == "curve":
        return permeability_curve({**data, "equation": equation})
    if equation == "r35" and kind not in PERMEABILITY_KINDS:
        raise ValueError("Choose the kind of permeability.")
    back = permeability_from_fzi if equation == "fzi" else permeability_from_r35
    samples, reasons, repeats = _measurements(data)
    for item in samples:
        if equation == "r35":
            item["value"] = winland_r35(item["permeability"], item["porosity"])
            continue
        item["rqi"] = rock_quality_index(item["permeability"], item["porosity"])
        item["normalizedPorosity"] = normalized_porosity(item["porosity"])
        item["value"] = item["rqi"] / item["normalizedPorosity"]
    if data.get("task") == "preset":
        if equation != "fzi":
            raise ValueError("Discrete rock types exist only for FZI.")
        return preset_limits(samples)
    limits = _limits(data.get("limits"))
    for item in samples:
        item["class"] = class_of(item["value"], limits)
    classes: list[dict[str, Any]] = []
    everything: list[float] = []
    for number in range(len(limits) + 1):
        own = [item for item in samples if item["class"] == number]
        described: dict[str, Any] = {
            "from": limits[number - 1] if number else None,
            "to": limits[number] if number < len(limits) else None,
            "count": len(own),
            "few": 0 < len(own) < FEW_SAMPLES,
            "mean": None,
            "scatter": None,
            "porosity": None,
            "line": [],
        }
        if own:
            mean = exp(sum(log(item["value"]) for item in own) / len(own))
            residuals = []
            for item in own:
                item["calculated"] = back(mean, item["porosity"])
                residuals.append(log10(item["permeability"] / item["calculated"]))
            everything += residuals
            low, high = min(x["porosity"] for x in own), max(x["porosity"] for x in own)
            described |= {
                "mean": mean,
                "scatter": _scatter(residuals, 1),
                "porosity": [low, high],
                "line": _line(low, high, partial(back, mean)),
            }
        classes.append(described)
    filled = sum(item["count"] > 0 for item in classes)
    return {
        "version": FORMULA_VERSION,
        "equation": equation,
        "permeabilityKind": kind if equation == "r35" else None,
        "samples": samples,
        "excludedCounts": reasons,
        "repeats": repeats,
        "classes": classes,
        "scatter": _scatter(everything, filled),
        "straight": _straight_line(samples),
    }
