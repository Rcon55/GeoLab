"""Relative permeability curves of two phases for core data.

Phase 1 is water, or oil in the pair of oil and gas. Phase 2 is the other one. Saturations are
fractions of the pore volume, and the curves run between the two residual saturations. Research
model: equations and limits are described in docs/science/relative-permeability.md. Only the
standard library is used, so the same file runs in native Python and in the browser.
"""

from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from itertools import pairwise
from math import exp, isfinite, log, log1p, log10, sqrt
from typing import Any

FORMULA_VERSION = "relative-permeability-3"
EQUATIONS = ("corey", "let")
# Search limits of the Corey exponent. A fit that stops at a limit is marked.
EXPONENT_LIMITS = (0.5, 20.0)
# The same for L, E and T.
LET_LIMITS = {"L": (1.0, 20.0), "E": (0.001, 1000.0), "T": (0.5, 20.0)}
LET_STARTS = ((2.0, 1.0, 2.0), (4.0, 10.0, 1.0), (1.5, 0.2, 4.0))
LEAST_POINTS = {"corey": 3, "let": 5}
# A parameter whose standard error is a factor of two or more is marked as poorly determined.
LOOSE = log(2)
# LET is preferred when chance alone would give such a gain less often than this.
CLEAR_CHANCE = 0.05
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


def let(mobile: float, end: float, lower: float, middle: float, upper: float) -> float:
    """Return relative permeability by LET. The parameters are L, E and T of the phase."""
    rising = mobile**lower
    return end * rising / (rising + middle * (1 - mobile) ** upper)


def _relative(equation: str, mobile: float, end: float, shape: Shape) -> float:
    if equation == "corey":
        return corey(mobile, end, shape["n"])
    return let(mobile, end, shape["L"], shape["E"], shape["T"])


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
    points: Sequence[tuple[float, float]],
    end: float,
    weights: str = "log",
    parts: Sequence[float] | None = None,
) -> tuple[dict[str, float], list[str]]:
    """Fit the exponent to (normalized saturation, kr) pairs between the end points.

    ``parts`` are weights of the points. All points weigh the same without them.
    """
    low, high = EXPONENT_LIMITS
    parts = parts or [1.0] * len(points)
    if weights == "log":
        pairs = [(log(mobile), log(value / end)) for mobile, value in points]
        exponent = sum(part * x * y for (x, y), part in zip(pairs, parts, strict=True)) / sum(
            part * x * x for (x, _), part in zip(pairs, parts, strict=True)
        )
    else:
        exponent = _least(
            lambda n: sum(
                part * (corey(mobile, end, n) - value) ** 2
                for (mobile, value), part in zip(points, parts, strict=True)
            ),
            EXPONENT_LIMITS,
        )
    bound = exponent <= low * (1 + 1e-6) or exponent >= high * (1 - 1e-6)
    return {"n": min(max(exponent, low), high)}, ["n"] if bound else []


def _solve(matrix: list[list[float]], right: Sequence[float]) -> list[float] | None:
    """Solve a small system of linear equations, or return None when it has no single answer."""
    rows = [[*row, value] for row, value in zip(matrix, right, strict=True)]
    size = len(rows)
    for column in range(size):
        pivot = max(range(column, size), key=lambda index: abs(rows[index][column]))
        if abs(rows[pivot][column]) < 1e-12:
            return None
        rows[column], rows[pivot] = rows[pivot], rows[column]
        for index in range(size):
            if index != column:
                share = rows[index][column] / rows[column][column]
                rows[index] = [
                    a - share * b for a, b in zip(rows[index], rows[column], strict=True)
                ]
    return [rows[index][size] / rows[index][index] for index in range(size)]


def fit_let(
    points: Sequence[tuple[float, float]],
    end: float,
    weights: str = "log",
    parts: Sequence[float] | None = None,
    start: Shape | None = None,
) -> tuple[dict[str, float], list[str], list[str]]:
    """Fit L, E and T. Return them with the names that stopped at a limit or are poorly determined.

    With u = L ln(x) - ln(E) - T ln(1 - x) the curve is end / (1 + exp(-u)). The damped
    least-squares search works with logarithms of the parameters, and the best of several starts
    is kept, so the same input gives the same answer. ``parts`` are weights of the points, and
    ``start`` replaces the usual starts when a near solution is known.
    """
    names = tuple(LET_LIMITS)
    low = [log(LET_LIMITS[name][0]) for name in names]
    high = [log(LET_LIMITS[name][1]) for name in names]
    places = [(log(mobile), log1p(-mobile)) for mobile, _ in points]
    roots = [sqrt(part) for part in parts] if parts else [1.0] * len(points)
    wanted = [log(value / end) if weights == "log" else value / end for _, value in points]

    def differences(where: Sequence[float]) -> list[float]:
        lower, upper = exp(where[0]), exp(where[2])
        found = []
        for (rise, fall), value, root in zip(places, wanted, roots, strict=True):
            tail = exp(-(lower * rise - where[1] - upper * fall))
            gap = (-log1p(tail) if weights == "log" else 1 / (1 + tail)) - value
            found.append(root * gap)
        return found

    def slopes(where: Sequence[float]) -> list[tuple[float, float, float]]:
        lower, upper = exp(where[0]), exp(where[2])
        found = []
        for (rise, fall), root in zip(places, roots, strict=True):
            tail = exp(-(lower * rise - where[1] - upper * fall))
            rate = root * (tail / (1 + tail) if weights == "log" else tail / (1 + tail) ** 2)
            found.append((rate * lower * rise, -rate, -rate * upper * fall))
        return found

    def normal(where: Sequence[float], gaps: Sequence[float]) -> tuple[list[list[float]], Any]:
        slope = slopes(where)
        matrix = [[sum(row[a] * row[b] for row in slope) for b in range(3)] for a in range(3)]
        return matrix, [
            sum(row[a] * gap for row, gap in zip(slope, gaps, strict=True)) for a in range(3)
        ]

    def search(start: Sequence[float]) -> tuple[float, list[float]]:
        where = [min(max(v, a), b) for v, a, b in zip(start, low, high, strict=True)]
        gaps = differences(where)
        error, damping = sum(gap * gap for gap in gaps), 0.001
        for _ in range(200):
            matrix, pull = normal(where, gaps)
            # A parameter at its limit stays there while the error pushes it outwards.
            free = [
                a
                for a in range(3)
                if not (where[a] <= low[a] and pull[a] > 0 or where[a] >= high[a] and pull[a] < 0)
            ]
            moved = False
            while free and damping < 1e9:
                step = _solve(
                    [
                        [matrix[a][b] + (damping * matrix[a][a] + 1e-12) * (a == b) for b in free]
                        for a in free
                    ],
                    [-pull[a] for a in free],
                )
                place = list(where)
                for a, change in zip(free, step or [0.0] * len(free), strict=True):
                    place[a] = min(max(where[a] + min(max(change, -1.0), 1.0), low[a]), high[a])
                trial = differences(place)
                less = sum(gap * gap for gap in trial)
                if less < error:
                    moved = error - less > 1e-14 * error
                    where, gaps, error, damping = place, trial, less, max(damping / 5, 1e-9)
                    break
                damping *= 4
            if not moved:
                break
        return error, where

    given = [[start[name] for name in names]] if start else LET_STARTS
    starts = [tuple(log(value) for value in values) for values in given]
    error, best = min((search(start) for start in starts), key=lambda found: found[0])
    bound = [
        name
        for a, name in enumerate(names)
        if best[a] <= low[a] + 1e-6 or best[a] >= high[a] - 1e-6
    ]
    inside = [a for a, name in enumerate(names) if name not in bound]
    matrix, _ = normal(best, differences(best))
    variance = error / (len(points) - len(names))
    loose = []
    for place, a in enumerate(inside):
        column = _solve(
            [[matrix[b][c] for c in inside] for b in inside],
            [float(index == place) for index in range(len(inside))],
        )
        if column is None or column[place] < 0 or sqrt(variance * column[place]) >= LOOSE:
            loose.append(names[a])
    return {name: exp(value) for name, value in zip(names, best, strict=True)}, bound, loose


def _fit(
    equation: str, points: Sequence[tuple[float, float]], end: float, weights: str
) -> dict[str, Any]:
    """Return the shape of a curve and its errors at the points."""
    if equation == "corey":
        (shape, bound), loose = fit_corey(points, end, weights), []
    else:
        shape, bound, loose = fit_let(points, end, weights)
    both = [(_relative(equation, x, end, shape), value) for x, value in points]
    sums = {
        "log": sum((log10(a) - log10(b)) ** 2 for a, b in both),
        "linear": sum((a - b) ** 2 for a, b in both),
    }
    return {
        "shape": shape,
        "bound": bound,
        "loose": loose,
        "errors": {name: sqrt(value / len(both)) for name, value in sums.items()},
        # More parameters always fit better, so equations are compared by this error.
        "adjusted": {name: sqrt(value / (len(both) - len(shape))) for name, value in sums.items()},
    }


def _chance(points: int, plain: float, flexible: float) -> float:
    """Return how often chance alone gives LET such a gain over Corey: an F-test of two parameters.

    The errors are roots of mean squares at the same points. With two added parameters the
    probability has a closed form. LET does not contain Corey exactly, so it is an estimate.
    """
    if plain <= 1e-6 or flexible >= plain:
        return 1.0
    return (flexible / plain) ** (points - 3)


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


def _gap(points: Sequence[tuple[float, float]], equation: str, shape: Shape) -> dict[str, float]:
    """Mean squares of the differences of one experiment from a common curve, its end being 1."""
    both = [(_relative(equation, x, 1, shape), value) for x, value in points]
    return {
        "log": sum((log10(a) - log10(b)) ** 2 for a, b in both) / len(both),
        "linear": sum((a - b) ** 2 for a, b in both) / len(both),
    }


def _mean_error(gaps: Sequence[Mapping[str, float]]) -> dict[str, float]:
    return {name: sqrt(sum(gap[name] for gap in gaps) / len(gaps)) for name in ("log", "linear")}


def common_curves(
    curves: Sequence[Mapping[str, Any]], points: list[dict[str, Any]], equation: str, weights: str
) -> list[dict[str, Any]]:
    """Fit one shape to all experiments of a branch and check it on every sample in turn.

    Values are divided by the end of their own curve, and every experiment weighs the same. A
    sample is left out with all its experiments. Its end points are taken from its own data, so
    the check judges the shape only. Points get the values of both fits.
    """
    own: dict[int, list[dict[str, Any]]] = {}
    for point in points:
        point["common"] = point["predicted"] = None
        if point["fitted"]:
            own.setdefault(point["curve"], []).append(point)
    groups: dict[tuple[Any, int], list[int]] = {}
    for number, curve in enumerate(curves):
        if curve["shape"]:
            groups.setdefault((curve["branch"], curve["phase"]), []).append(number)

    def fit(numbers: Sequence[int], start: Shape | None = None) -> tuple[Any, list[str], list[str]]:
        pairs, parts = [], []
        for number in numbers:
            pairs += scaled[number]
            parts += [1 / len(scaled[number])] * len(scaled[number])
        mean = sum(parts) / len(parts)
        parts = [part / mean for part in parts]
        if equation == "corey":
            return *fit_corey(pairs, 1, weights, parts), []
        return fit_let(pairs, 1, weights, parts, start)

    found = []
    for (branch, phase), numbers in groups.items():
        scaled = {
            number: [(point["share"], point["kr"] / curves[number]["end"]) for point in own[number]]
            for number in numbers
        }
        samples = list(dict.fromkeys(curves[number]["sample"] for number in numbers))
        about = {
            "branch": branch,
            "phase": phase,
            "samples": len(samples),
            "experiments": len(numbers),
            "points": sum(len(pairs) for pairs in scaled.values()),
        }
        if len(samples) < 2:
            found.append({**about, "shape": None, "reason": "one_sample"})
            continue
        shape, bound, loose = fit(numbers)
        held = []
        for sample in samples:
            left = [number for number in numbers if curves[number]["sample"] == sample]
            rest = [number for number in numbers if curves[number]["sample"] != sample]
            without = fit(rest, shape)[0]
            gaps = [_gap(scaled[number], equation, without) for number in left]
            held.append({"sample": sample, "shape": without, "errors": _mean_error(gaps)})
            for number in left:
                end = curves[number]["end"]
                for point in own[number]:
                    point["common"] = _relative(equation, point["share"], end, shape)
                    point["predicted"] = _relative(equation, point["share"], end, without)
        found.append(
            {
                **about,
                "shape": shape,
                "bound": bound,
                "loose": loose,
                "reason": None,
                "errors": _mean_error([_gap(scaled[n], equation, shape) for n in numbers]),
                # The same error when every experiment keeps its own curve.
                "own": _mean_error(
                    [_gap(scaled[n], equation, curves[n]["shape"]) for n in numbers]
                ),
                # Every sample weighs the same here.
                "check": _mean_error(
                    [{name: value**2 for name, value in item["errors"].items()} for item in held]
                ),
                "held": held,
                # Along the normalized saturation of phase 1, as both phases are drawn together.
                "line": [
                    [share if phase == 1 else 1 - share, kr]
                    for share, kr in _line(equation, 0, 0, 1, shape)
                ],
            }
        )
    return found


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
            raise ValueError("Parameters and ends of the curves must be positive.")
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
    """Refit n or L with the residual saturation of the phase moved down and up."""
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
        name = "n" if equation == "corey" else "L"
        found.append(_fit(equation, pairs, end, weights)["shape"][name] if enough else None)
    return found


def _empty(phase: int, residual: Sequence[float | None], values: Sequence[float]) -> dict[str, Any]:
    """Return a curve that is not fitted yet."""
    return {
        "phase": phase,
        "shape": None,
        "bound": [],
        "loose": [],
        "s1r": residual[0],
        "s2r": residual[1],
        "end": None,
        "points": 0,
        "zeros": sum(value == 0 for value in values),
        "aboveOne": sum(value > 1 for value in values),
        "wrongWay": 0,
        "errors": None,
        "adjusted": None,
        "rival": None,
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
        fitted = _fit(equation, pairs, end, weights)

        def line(equation: str, shape: Shape) -> list[list[float]]:
            return [
                [s if phase == 1 else 1 - s, kr]
                for s, kr in _line(equation, own, other, end, shape)
            ]

        if equation == "let":
            # Corey on the same points shows whether two more parameters are worth it.
            plain = _fit("corey", pairs, end, weights)
            chance = _chance(len(pairs), plain["errors"][weights], fitted["errors"][weights])
            curve["rival"] = {
                **plain,
                "line": line("corey", plain["shape"]),
                "chance": chance,
                "clear": chance < CLEAR_CHANCE,
            }
        curve |= {
            **fitted,
            "shifted": _sensitivity(
                [(saturation[row], values[row]) for row in inner], own, other, end, options
            ),
            "line": line(equation, fitted["shape"]),
        }
    used = set(inner)
    for point in points:
        point["calculated"] = (
            _relative(equation, point["share"], end, curve["shape"]) if curve["shape"] else None
        )
        point["fitted"] = bool(curve["shape"]) and point["row"] in used
    return curve, points


def run(data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None) -> dict[str, Any]:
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
    # Asked for on its own, because one shape for all samples is a claim about the rock.
    common = (
        {"common": common_curves(curves, points, equation, weights)} if data.get("common") else {}
    )
    return {
        "version": FORMULA_VERSION,
        "equation": equation,
        "curves": curves,
        "points": points,
        **common,
        "excludedCounts": {name: number for name, number in reasons.items() if number},
    }
