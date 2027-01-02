"""Relative permeability curves of two phases for core data.

Phase 1 is water, or oil in the pair of oil and gas. Phase 2 is the other one. Saturations are
fractions of the pore volume, and the curves run between the two residual saturations. Research
model: equations and limits are described in docs/science/relative-permeability.md. Only the
standard library is used, so the same file runs in native Python and in the browser.
"""

from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from itertools import pairwise
from math import exp, isfinite, log, log10, sqrt
from typing import Any

FORMULA_VERSION = "relative-permeability-1"
EQUATIONS = ("corey",)
# Search limits of the Corey exponent. A fit that stops at a limit is marked.
EXPONENT_LIMITS = (0.5, 20.0)
LEAST_POINTS = {"corey": 3}
# Shift of the residual saturation that shows how much the exponent depends on it.
SHIFT = 0.02
LINE_POINTS = 100
# Points that bring the line close to the residual saturation on a logarithmic chart.
NEAR_END = (0.0005, 0.001, 0.002, 0.005)
SAME = 1e-9
SCAN = 60

Shape = Mapping[str, float]


def _number(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    number = float(value)
    return number if isfinite(number) else None


def normalized(saturation: float, own: float, other: float) -> float:
    """Return the share of the mobile saturation: 0 at the own residual, 1 at the other one."""
    mobile = 1 - own - other
    if min(own, other) < 0 or mobile <= SAME:
        raise ValueError("The sum of the residual saturations must be less than 100 percent.")
    value = (saturation - own) / mobile
    if value < -SAME or value > 1 + SAME:
        raise ValueError("The saturation is beyond the residual saturations.")
    # Only the rounding error is removed here.
    return 0.0 if value < SAME else 1.0 if value > 1 - SAME else value


def corey(mobile: float, end: float, exponent: float) -> float:
    """Return relative permeability for the normalized saturation of the phase."""
    return end * mobile**exponent


def _relative(equation: str, mobile: float, end: float, shape: Shape) -> float:
    return corey(mobile, end, shape["n"])


def _least(function: Callable[[float], float], limits: tuple[float, float]) -> float:
    """Find the minimum on a logarithmic grid and refine it. The same input gives the same answer."""
    low, high = (log(value) for value in limits)
    grid = [low + (high - low) * index / SCAN for index in range(SCAN + 1)]
    best = min(range(SCAN + 1), key=lambda index: function(exp(grid[index])))
    a, b = grid[max(best - 1, 0)], grid[min(best + 1, SCAN)]
    share = (sqrt(5) - 1) / 2
    for _ in range(60):
        c, d = b - share * (b - a), a + share * (b - a)
        if function(exp(c)) <= function(exp(d)):
            b = d
        else:
            a = c
    return exp((a + b) / 2)


def fit_corey(
    points: Sequence[tuple[float, float]], end: float, weights: str = "log"
) -> tuple[dict[str, float], list[str]]:
    """Fit the exponent to (normalized saturation, kr) pairs between the end points."""
    low, high = EXPONENT_LIMITS
    if weights == "log":
        pairs = [(log(mobile), log(value / end)) for mobile, value in points]
        exponent = sum(x * y for x, y in pairs) / sum(x * x for x, _ in pairs)
    else:
        exponent = _least(
            lambda n: sum((corey(mobile, end, n) - value) ** 2 for mobile, value in points),
            EXPONENT_LIMITS,
        )
    bound = exponent <= low * (1 + 1e-6) or exponent >= high * (1 - 1e-6)
    return {"n": min(max(exponent, low), high)}, ["n"] if bound else []


def _line(equation: str, own: float, other: float, end: float, shape: Shape) -> list[list[float]]:
    """Return (saturation of the phase, kr) pairs between the residual saturations."""
    places = sorted({*NEAR_END, *(index / LINE_POINTS for index in range(LINE_POINTS + 1))})
    return [
        [own + place * (1 - own - other), _relative(equation, place, end, shape)]
        for place in places
    ]


def _typed(data: Mapping[str, Any], name: str) -> float:
    value = _number(data[name])
    if value is None or value < 0:
        raise ValueError("Enter the end points as numbers that are not negative.")
    return value


def typed_curves(data: Mapping[str, Any]) -> dict[str, Any]:
    """Calculate the curves of both phases from parameters, without measurements."""
    ends = data["ends"]
    residual = [_typed(ends, "s1r"), _typed(ends, "s2r")]
    normalized(residual[0], *residual)
    curves = []
    for phase in (1, 2):
        end = _typed(ends, f"kr{phase}")
        shape = {name: _number(value) for name, value in data["shapes"][phase - 1].items()}
        if end == 0 or any(value is None or value <= 0 for value in shape.values()):
            raise ValueError("Exponents and ends of the curves must be positive.")
        own, other = residual[phase - 1], residual[2 - phase]
        line = _line(data["equation"], own, other, end, shape)
        curves.append(
            {
                "phase": phase,
                "shape": shape,
                "s1r": residual[0],
                "s2r": residual[1],
                "end": end,
                "line": [[s if phase == 1 else 1 - s, kr] for s, kr in line],
            }
        )
    return {
        "version": FORMULA_VERSION,
        "equation": data["equation"],
        "curves": curves,
        "points": [],
        "excludedCounts": {},
    }


def _end(
    rule: Mapping[str, Any], rows: Sequence[int], column: Sequence[Any] | None
) -> tuple[float | None, str | None]:
    """Return a typed end point or the one value of a column for an experiment."""
    if rule["from"] == "typed":
        return _typed(rule, "value"), None
    values = {number for row in rows if (number := _number((column or ())[row])) is not None}
    if len(values) != 1:
        return None, "conflicting_end" if values else "missing_end"
    return values.pop(), None


def _sensitivity(
    points: Sequence[tuple[float, float]], own: float, other: float, end: float, options: Any
) -> list[float | None]:
    """Refit with the residual saturation of the phase moved down and up."""
    equation, weights = options
    found: list[float | None] = []
    for shift in (-SHIFT, SHIFT):
        moved = own + shift
        inside = (
            [(s - moved) / (1 - moved - other) for s, _ in points]
            if moved >= 0 and 1 - moved - other > SAME
            else []
        )
        pairs = [(x, kr) for x, (_, kr) in zip(inside, points, strict=False) if SAME < x < 1 - SAME]
        enough = len(pairs) >= LEAST_POINTS[equation]
        found.append(fit_corey(pairs, end, weights)[0]["n"] if enough else None)
    return found


def _empty(phase: int, residual: Sequence[float | None], values: Sequence[float]) -> dict[str, Any]:
    """Return a curve that is not fitted yet."""
    return {
        "phase": phase,
        "shape": None,
        "bound": [],
        "s1r": residual[0],
        "s2r": residual[1],
        "end": None,
        "points": 0,
        "zeros": sum(value == 0 for value in values),
        "aboveOne": sum(value > 1 for value in values),
        "wrongWay": 0,
        "errors": None,
        "shifted": [None, None],
        "line": [],
        "reason": None,
    }


def _phase(
    phase: int,
    rows: Sequence[int],
    first: Sequence[float | None],
    values: Sequence[float | None],
    residual: Sequence[float],
    rule: Mapping[str, Any],
    column: Sequence[Any] | None,
    options: tuple[str, str],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Fit one phase of one experiment. Rows are valid and lie between the residual saturations."""
    equation, weights = options
    own, other = residual[phase - 1], residual[2 - phase]
    saturation = {row: first[row] if phase == 1 else 1 - first[row] for row in rows}
    curve = _empty(phase, residual, [values[row] for row in rows])
    ordered = sorted(rows, key=lambda row: saturation[row])
    # Relative permeability of a phase grows with its own saturation.
    curve["wrongWay"] = sum(
        values[b] < values[a] for a, b in pairwise(ordered) if saturation[b] - saturation[a] > SAME
    )
    share = {row: normalized(saturation[row], own, other) for row in rows}
    if rule["from"] == "last":
        ends = {values[row] for row in rows if share[row] == 1}
        end, reason = (
            (ends.pop(), None)
            if len(ends) == 1
            else (None, "conflicting_end" if ends else "no_end_point")
        )
    else:
        end, reason = _end(rule, rows, column)
    points = [
        {"row": row, "phase": phase, "s1": first[row], "share": share[row], "kr": values[row]}
        for row in sorted(rows)
    ]
    inner = [row for row in rows if 0 < share[row] < 1 and values[row] > 0]
    curve["points"] = len(inner)
    if end is not None and end <= 0:
        reason = "zero_end"
    elif end is not None:
        curve["end"] = end
        if len(inner) < LEAST_POINTS[equation]:
            reason = "few_points"
    curve["reason"] = reason
    if reason is None:
        pairs = [(share[row], values[row]) for row in inner]
        shape, bound = fit_corey(pairs, end, weights)
        calculated = [_relative(equation, x, end, shape) for x, _ in pairs]
        both = list(zip(calculated, (kr for _, kr in pairs), strict=True))
        line = _line(equation, own, other, end, shape)
        curve |= {
            "shape": shape,
            "bound": bound,
            "errors": {
                "log": sqrt(sum((log10(a) - log10(b)) ** 2 for a, b in both) / len(both)),
                "linear": sqrt(sum((a - b) ** 2 for a, b in both) / len(both)),
            },
            "shifted": _sensitivity(
                [(saturation[row], values[row]) for row in inner], own, other, end, options
            ),
            "line": [[s if phase == 1 else 1 - s, kr] for s, kr in line],
        }
    used = set(inner)
    for point in points:
        point["calculated"] = (
            _relative(equation, point["share"], end, curve["shape"]) if curve["shape"] else None
        )
        point["fitted"] = bool(curve["shape"]) and point["row"] in used
    return curve, points


def run(
    data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None
) -> dict[str, Any]:
    """Fit every phase of every experiment and branch, or calculate curves from parameters.

    The calculation is short, so ``report`` of the common contract is not used.
    """
    equation = data["equation"]
    if equation not in EQUATIONS:
        raise ValueError("Choose the equation.")
    if "shapes" in data:
        return typed_curves(data)
    weights = data.get("weights", "log")
    if weights not in ("log", "linear"):
        raise ValueError("Choose what the fit compares.")
    rows, ends = data["rows"], data["ends"]
    count = len(rows["sample"])
    if any(len(column) != count for column in rows.values()):
        raise ValueError("Columns must have the same number of rows.")
    if data["saturationPhase"] not in (1, 2):
        raise ValueError("The saturation phase must be declared.")
    nothing = [None] * count
    experiments, branches = rows.get("experiment", nothing), rows.get("branch", nothing)
    read = [_number(value) for value in rows["saturation"]]
    # The axis is the saturation of phase 1. The other one is subtracted from 1.
    first = read if data["saturationPhase"] == 1 else [v if v is None else 1 - v for v in read]
    measured = {
        phase: [_number(value) for value in rows.get(f"kr{phase}", nothing)] for phase in (1, 2)
    }
    reasons: Counter[str] = Counter()
    groups: dict[tuple[str, Any, Any], list[int]] = {}
    for row, name in enumerate(rows["sample"]):
        if name is None or name == "":
            reasons["missing_sample"] += 1
        elif first[row] is None:
            reasons["missing_saturation"] += 1
        elif not 0 <= first[row] <= 1:
            reasons["saturation_out_of_range"] += 1
        else:
            groups.setdefault((str(name), experiments[row], branches[row]), []).append(row)

    curves: list[dict[str, Any]] = []
    points: list[dict[str, Any]] = []
    for (sample, experiment, branch), own in groups.items():
        present = {}
        for phase, values in measured.items():
            given = [row for row in own if values[row] is not None]
            present[phase] = [row for row in given if values[row] >= 0]
            reasons["negative_value"] += len(given) - len(present[phase])
        used = sorted({*present[1], *present[2]})
        reasons["missing_value"] += sum(
            all(values[row] is None for values in measured.values()) for row in own
        )
        if not used:
            continue
        residual, refusal = [], None
        for name, last in (
            ("s1r", min(first[row] for row in used)),
            ("s2r", 1 - max(first[row] for row in used)),
        ):
            if ends[name]["from"] == "last":
                value, reason = last, None
            else:
                value, reason = _end(ends[name], used, rows.get(name))
            refusal = refusal or reason
            residual.append(value)
        if refusal is None and (min(residual) < 0 or 1 - sum(residual) <= SAME):
            refusal = "wrong_residuals"
        about = {"sample": sample, "experiment": experiment, "branch": branch}
        for phase, given in present.items():
            if not given:
                continue
            if refusal is not None:
                empty = _empty(phase, residual, [measured[phase][row] for row in given])
                curves.append({**about, **empty, "reason": refusal})
                continue
            between = [
                row for row in given if residual[0] - SAME <= first[row] <= 1 - residual[1] + SAME
            ]
            reasons["beyond_residual"] += len(given) - len(between)
            curve, own_points = _phase(
                phase,
                between,
                first,
                measured[phase],
                residual,
                ends[f"kr{phase}"],
                rows.get(f"kr{phase}e"),
                (equation, weights),
            )
            points += [{**point, "curve": len(curves)} for point in own_points]
            curves.append({**about, **curve})
    if not any(curve["shape"] for curve in curves):
        names = {curve["reason"] for curve in curves}
        raise ValueError(
            "No curve has an end point. Take the last point of both saturations or type the end."
            if names == {"no_end_point"}
            else "No curve has enough points between the residual saturations."
        )
    return {
        "version": FORMULA_VERSION,
        "equation": equation,
        "curves": curves,
        "points": points,
        "excludedCounts": {name: number for name, number in reasons.items() if number},
    }
