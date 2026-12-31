"""Leverett J-function and common curves for core capillary data.

J = Pc * sqrt(k / phi) / (sigma * cos(theta)) in SI units, with the contact angle through the
wetting phase. Research model: equations and limits are described in
docs/science/leverett-model.md. Only the standard library is used, so the same file runs in
native Python and in the browser.
"""

from bisect import bisect_right
from collections import Counter
from collections.abc import Callable, Mapping, Sequence
from itertools import pairwise
from math import ceil, cos, exp, inf, isfinite, log, radians, sqrt
from statistics import median
from typing import Any, NamedTuple

FORMS = ("power", "threshold", "smooth", "piecewise")
FORMULA_VERSION = "leverett-1"
LINE_POINTS = 120
SEARCH_STEPS = 1000
# Search limits of the parametric forms. A fit that stops at a limit is marked.
SLOPE_LIMITS = (0.02, 20.0)
SMOOTH_LIMITS = (1.02, 20.0)
SCALE_MARGIN = log(100)
# exp() of a larger number is only met far outside a usable fit. The guard prevents an overflow.
LARGE = 300.0


class Step(NamedTuple):
    row: int
    sample: str
    log_j: float
    saturation: float
    weight: float


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        return None
    return float(value)


def _positive(value: Any, name: str) -> float:
    if _number(value) is None or value <= 0:
        raise ValueError(f"{name} must be finite and positive.")
    return float(value)


def wetting_angle_deg(angle_deg: float, *, through_wetting: bool = True) -> float:
    """Return the contact angle through the wetting phase, at least 0 and below 90 degrees."""
    value = _number(angle_deg)
    angle = -1.0 if value is None else value if through_wetting else 180.0 - value
    if not 0 <= angle < 90:
        raise ValueError(
            "Contact angle through the wetting phase must be at least 0 and below 90 degrees."
        )
    return angle


def pressure_per_j(
    porosity: float, permeability_m2: float, tension_n_m: float, angle_deg: float
) -> float:
    """Return the pressure in Pa that corresponds to J = 1."""
    porosity = _positive(porosity, "Porosity")
    if porosity > 1:
        raise ValueError("Porosity must not exceed 1.")
    permeability = _positive(permeability_m2, "Permeability")
    tension = _positive(tension_n_m, "Interfacial tension")
    factor = tension * cos(radians(wetting_angle_deg(angle_deg))) * sqrt(porosity / permeability)
    if not isfinite(factor) or factor <= 0:
        raise ValueError("Calculated pressure scale is not finite.")
    return factor


def leverett_j(
    pressure_pa: float, porosity: float, permeability_m2: float, tension_n_m: float, angle_deg: float
) -> float:
    """Return dimensionless J for a positive capillary pressure in Pa."""
    value = _positive(pressure_pa, "Capillary pressure") / pressure_per_j(
        porosity, permeability_m2, tension_n_m, angle_deg
    )
    if not isfinite(value) or value <= 0:
        raise ValueError("Calculated J is not finite.")
    return value


def pressure_from_j(
    j: float, porosity: float, permeability_m2: float, tension_n_m: float, angle_deg: float
) -> float:
    """Return capillary pressure in Pa for a positive J."""
    value = _positive(j, "J") * pressure_per_j(porosity, permeability_m2, tension_n_m, angle_deg)
    if not isfinite(value) or value <= 0:
        raise ValueError("Calculated pressure is not finite.")
    return value


# Preparation of steps


def _constant(values: Sequence[Any], name: str, limit: float) -> tuple[float | None, str | None]:
    """Return one value of a sample property, or the reason why there is none."""
    present = {float(value) for value in values if _number(value) is not None}
    if not present:
        return None, f"missing_{name}"
    if len(present) > 1:
        return None, f"conflicting_{name}"
    value = present.pop()
    return (value, None) if 0 < value <= limit else (None, f"invalid_{name}")


def prepare(data: Mapping[str, Any]) -> dict[str, Any]:
    """Calculate J for usable steps and name the reason of every exclusion."""
    columns = data["steps"]
    names = columns["sample"]
    count = len(names)
    for name in ("pressure", "saturation", "porosity", "permeability"):
        if len(columns[name]) != count:
            raise ValueError("Columns must have the same number of rows.")
    branches = columns.get("branch") or [None] * count
    if len(branches) != count:
        raise ValueError("Columns must have the same number of rows.")
    conditions = data["conditions"]
    tension = _positive(conditions["tension"], "Interfacial tension")
    angle = wetting_angle_deg(
        conditions["angle"], through_wetting=conditions.get("angleThrough", "wetting") == "wetting"
    )
    phase = data.get("saturationPhase")
    if phase not in ("wetting", "nonwetting"):
        raise ValueError("The saturation phase must be declared.")
    known = {branch for name, branch in zip(names, branches, strict=True) if name is not None}
    if "branch" in data:
        chosen = data["branch"]
    elif len(known) > 1:
        raise ValueError("Choose one branch. Drainage and imbibition cannot be fitted together.")
    else:
        chosen = next(iter(known), None)

    excluded_steps: list[dict[str, Any]] = []
    groups: dict[str, list[int]] = {}
    for row, name in enumerate(names):
        if name is None or name == "":
            excluded_steps.append({"row": row, "reason": "missing_sample"})
        elif branches[row] != chosen:
            excluded_steps.append({"row": row, "reason": "other_branch"})
        else:
            groups.setdefault(str(name), []).append(row)

    excluded_samples: list[dict[str, Any]] = []
    samples: list[dict[str, Any]] = []
    steps: list[Step] = []
    for name, rows in groups.items():
        porosity, reason = _constant([columns["porosity"][row] for row in rows], "porosity", 1)
        if reason is None:
            permeability, reason = _constant(
                [columns["permeability"][row] for row in rows], "permeability", inf
            )
        if reason is not None:
            excluded_samples.append({"sample": name, "steps": len(rows), "reason": reason})
            continue
        scale = pressure_per_j(porosity, permeability, tension, angle)
        usable: list[tuple[int, float, float]] = []
        rejected: list[dict[str, Any]] = []
        for row in rows:
            pressure = _number(columns["pressure"][row])
            saturation = _number(columns["saturation"][row])
            if pressure is None:
                step_reason = "missing_pressure"
            elif pressure <= 0:
                step_reason = "nonpositive_pressure"
            elif saturation is None:
                step_reason = "missing_saturation"
            elif not 0 <= saturation <= 1:
                step_reason = "saturation_out_of_range"
            else:
                value = log(pressure) - log(scale)
                usable.append(
                    (row, value, saturation if phase == "wetting" else 1.0 - saturation)
                )
                continue
            rejected.append({"row": row, "reason": step_reason})
        excluded_steps += rejected
        if len(usable) < 2:
            excluded_samples.append({"sample": name, "steps": len(usable), "reason": "few_steps"})
            continue
        samples.append(
            {
                "sample": name,
                "porosity": porosity,
                "permeability": permeability,
                "pressurePerJ": scale,
                "steps": len(usable),
            }
        )
        steps += [Step(row, name, u, s, 1 / len(usable)) for row, u, s in usable]
    excluded_steps.sort(key=lambda item: item["row"])
    return {
        "angle": angle,
        "branch": chosen,
        "samples": samples,
        "steps": steps,
        "excludedSteps": excluded_steps,
        "excludedSamples": excluded_samples,
    }


# Parametric forms. Each one returns the mobile saturation Se for ln J, a scale and a slope.


def _power(u: Sequence[float], scale: float, slope: float) -> list[float]:
    return [exp(min(slope * (scale - x), LARGE)) for x in u]


def _threshold(u: Sequence[float], scale: float, slope: float) -> list[float]:
    return [1.0 if x <= scale else exp(slope * (scale - x)) for x in u]


def _smooth(u: Sequence[float], scale: float, slope: float) -> list[float]:
    power = 1 / slope - 1
    return [(1 + exp(min(slope * (x - scale), LARGE))) ** power for x in u]


_CURVES = {"power": _power, "threshold": _threshold, "smooth": _smooth}


def _minimize(function, start: tuple[float, float], size: tuple[float, float], tolerance: float):
    """Nelder-Mead search in two dimensions."""
    points = [start, (start[0] + size[0], start[1]), (start[0], start[1] + size[1])]
    ranked = sorted((function(*point), point) for point in points)
    for _ in range(200):
        (best, a), (middle, b), (worst, c) = ranked
        spread = max(abs(b[0] - a[0]), abs(c[0] - a[0]), abs(b[1] - a[1]), abs(c[1] - a[1]))
        if spread < tolerance:
            break
        center = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)

        def move(factor: float, center=center, c=c):
            point = (center[0] + factor * (c[0] - center[0]), center[1] + factor * (c[1] - center[1]))
            return function(*point), point

        trial = move(-1)
        if trial[0] < best:
            trial = min(trial, move(-2))
        elif trial[0] >= middle:
            trial = min(trial, move(-0.5 if trial[0] < worst else 0.5))
        if trial[0] < worst:
            ranked[2] = trial
        else:
            for index, point in ((1, b), (2, c)):
                point = ((a[0] + point[0]) / 2, (a[1] + point[1]) / 2)
                ranked[index] = (function(*point), point)
        ranked.sort()
    return ranked[0]


def _inverse(matrix: list[list[float]]) -> list[list[float]] | None:
    size = len(matrix)
    scales = [sqrt(matrix[i][i]) for i in range(size)]
    if min(scales) < 1e-9:
        return None
    rows = [
        [matrix[i][j] / scales[i] / scales[j] for j in range(size)]
        + [float(i == j) for j in range(size)]
        for i in range(size)
    ]
    for i in range(size):
        pivot = max(range(i, size), key=lambda row: abs(rows[row][i]))
        if abs(rows[pivot][i]) < 1e-7:
            return None
        rows[i], rows[pivot] = rows[pivot], rows[i]
        rows[i] = [value / rows[i][i] for value in rows[i]]
        for j in range(size):
            if j != i:
                factor = rows[j][i]
                rows[j] = [x - factor * y for x, y in zip(rows[j], rows[i], strict=True)]
    return [[rows[i][size + j] / scales[i] / scales[j] for j in range(size)] for i in range(size)]


def _fit_parametric(form: str, steps: Sequence[Step], lower: float | None) -> dict[str, Any]:
    curve = _CURVES[form]
    ordered = sorted(steps, key=lambda step: step.log_j)
    first, last = ordered[0].log_j, ordered[-1].log_j
    if last - first < 1e-9:
        raise ValueError("At least two different values of J are needed.")
    lowest = min(step.saturation for step in ordered)
    slopes = SMOOTH_LIMITS if form == "smooth" else SLOPE_LIMITS
    shift = 1.0 if form == "smooth" else 0.0
    low, high = log(slopes[0] - shift), log(slopes[1] - shift)
    left, right = first - SCALE_MARGIN, last + SCALE_MARGIN

    def arrays(items: Sequence[Step]):
        return tuple([getattr(s, name) for s in items] for name in ("log_j", "saturation", "weight"))

    def limit(shape: Sequence[float], observed: Sequence[float], weights: Sequence[float]) -> float:
        # For a given shape the error is quadratic in the lower limit, so the best value is exact.
        if lower is not None:
            return lower
        below = above = 0.0
        for f, s, w in zip(shape, observed, weights, strict=True):
            rest = 1 - f
            below += w * rest * rest
            above += w * rest * (s - f)
        return min(max(above / below, 0.0), lowest) if below > 0 else 0.0

    def objective(items: Sequence[Step]):
        u, observed, weights = arrays(items)

        def error(scale: float, slope: float) -> float:
            if not (left <= scale <= right and low <= slope <= high):
                return inf
            shape = curve(u, scale, exp(slope) + shift)
            limit_value = limit(shape, observed, weights)
            rest = 1 - limit_value
            return sum(
                [
                    w * (limit_value + rest * f - s) ** 2
                    for f, s, w in zip(shape, observed, weights, strict=True)
                ]
            )

        return error

    # A rough search on a part of the steps only chooses where the full search starts.
    stride = ceil(len(ordered) / SEARCH_STEPS)
    rough = objective(ordered[stride // 2 :: stride])
    grid = sorted(
        (rough(a, b), a, b)
        for a in [first - 1 + (last - first + 1) * i / 12 for i in range(13)]
        for b in [low + (high - low) * i / 10 for i in range(11)]
    )
    size = ((last - first + 1) / 12, (high - low) / 10)
    start = min(_minimize(rough, (a, b), size, 1e-4) for _, a, b in grid[:2])
    full = objective(ordered)
    error, (scale, slope_log) = (
        _minimize(full, start[1], (0.03, 0.03), 1e-6)
        if stride > 1
        else _minimize(full, start[1], (0.01, 0.01), 1e-9)
    )
    slope = exp(slope_log) + shift
    u, observed, weights = arrays(ordered)
    shape = curve(u, scale, slope)
    limit_value = limit(shape, observed, weights)

    # Parameters are uncertain when a change of one can be offset by the others.
    delta = 1e-4
    columns = [
        [(1 - limit_value) * (a - b) / delta for a, b in zip(changed, shape, strict=True)]
        for changed in (
            curve(u, scale + delta, slope),
            curve(u, scale, exp(slope_log + delta) + shift),
        )
    ]
    if lower is None:
        columns.append([1 - f for f in shape])
    normal = [
        [sum(w * x * y for w, x, y in zip(weights, one, two, strict=True)) for two in columns]
        for one in columns
    ]
    samples = len({step.sample for step in ordered})
    inverse = _inverse(normal)
    names = {"power": ("a", "b"), "threshold": ("Je", "lambda"), "smooth": ("alpha", "n")}[form]
    flags: dict[str, str] = {}
    for index, name in enumerate((*names, "Swr")[: len(columns)]):
        # The first two parameters are logarithms: 0.7 means a factor of two.
        allowed = 0.7 if index < 2 else 0.1
        spread = inf if inverse is None else sqrt(max(inverse[index][index], 0) * error / samples)
        if spread > allowed:
            flags[name] = "undetermined"
    if form == "threshold":
        if scale < first:
            flags[names[0]] = "undetermined"
        if scale > ordered[-2].log_j:
            flags[names[1]] = "undetermined"
    if min(scale - left, right - scale) < 1e-3:
        flags[names[0]] = "bound"
    if min(slope_log - low, high - slope_log) < 1e-3:
        flags[names[1]] = "bound"
    if lower is None and (limit_value <= 1e-9 or limit_value >= lowest - 1e-9):
        flags["Swr"] = "bound"
    values = {
        # J = a * Se ** -b, so a is J at full saturation and b is the inverse slope.
        "power": (exp(scale), 1 / slope),
        "threshold": (exp(scale), slope),
        "smooth": (exp(-scale), slope),
    }[form]
    return {
        "parameters": dict(zip((*names, "Swr"), (*values, limit_value), strict=True)),
        "flags": flags,
        "scale": scale,
        "slope": slope,
        "range": [exp(first), exp(last)],
    }


def _interpolate(u: Sequence[float], values: Sequence[float], x: float) -> float | None:
    if not u[0] <= x <= u[-1]:
        return None
    index = min(max(bisect_right(u, x), 1), len(u) - 1)
    width = u[index] - u[index - 1]
    part = (x - u[index - 1]) / width if width > 0 else 0.0
    return values[index - 1] + (values[index] - values[index - 1]) * part


def _fit_piecewise(steps: Sequence[Step], knots: int) -> dict[str, Any]:
    groups: dict[str, dict[float, list[float]]] = {}
    for step in steps:
        groups.setdefault(step.sample, {}).setdefault(step.log_j, []).append(step.saturation)
    curves = [
        (sorted(group), [sum(group[u]) / len(group[u]) for u in sorted(group)])
        for group in groups.values()
        if len(group) > 1
    ]
    if not curves:
        raise ValueError("At least two different values of J are needed.")
    # Knots stand where at least half of the samples have measurements.
    needed = ceil(len(curves) / 2)
    ends = sorted({end for u, _ in curves for end in (u[0], u[-1])})
    covered = [x for x in ends if sum(u[0] <= x <= u[-1] for u, _ in curves) >= needed]
    if not covered or covered[-1] - covered[0] < 1e-9:
        raise ValueError("The curves of the samples do not have a common range of J.")
    first, last = covered[0], covered[-1]
    nodes = []
    for index in range(knots):
        x = last if index == knots - 1 else first + (last - first) * index / (knots - 1)
        values = [
            value for u, s in curves if (value := _interpolate(u, s, x)) is not None
        ]
        if values:
            nodes.append((x, median(values), len(values), min(values), max(values)))
    flags = {}
    if any(b[1] > a[1] + 1e-12 for a, b in pairwise(nodes)):
        flags["knots"] = "not_decreasing"
    return {
        "parameters": {
            "knots": [
                {"J": exp(x), "S": s, "samples": n, "min": low, "max": high}
                for x, s, n, low, high in nodes
            ]
        },
        "flags": flags,
        "nodes": ([node[0] for node in nodes], [node[1] for node in nodes]),
        "range": [exp(first), exp(last)],
    }


def fit(form: str, steps: Sequence[Step], *, lower: float | None = 0.0, knots: int = 5):
    """Fit one form. The lower saturation limit is fitted when it is None."""
    if form not in FORMS:
        raise ValueError("Unknown form of the common curve.")
    if not steps:
        raise ValueError("There are no usable steps.")
    if lower is not None and (_number(lower) is None or not 0 <= lower < 1):
        raise ValueError("The lower saturation limit must be at least 0 and below 1.")
    if isinstance(knots, bool) or not isinstance(knots, int) or not 3 <= knots <= 8:
        raise ValueError("The number of knots must be from 3 to 8.")
    result = (
        _fit_piecewise(steps, knots)
        if form == "piecewise"
        else _fit_parametric(form, steps, lower)
    )
    return {"form": form, **result}


def predict(fitted: Mapping[str, Any], log_j: Sequence[float]) -> list[float | None]:
    """Return saturation for ln J. None marks a step where the form is not defined."""
    if fitted["form"] == "piecewise":
        return [_interpolate(*fitted["nodes"], x) for x in log_j]
    lower = fitted["parameters"]["Swr"]
    shape = _CURVES[fitted["form"]](log_j, fitted["scale"], fitted["slope"])
    # Only the power law can exceed full saturation. Such a value is refused, not clipped.
    return [lower + (1 - lower) * f if f <= 1 else None for f in shape]


def _line(fitted: Mapping[str, Any]) -> list[list[float]]:
    first, last = (log(value) for value in fitted["range"])
    points = {first + (last - first) * i / (LINE_POINTS - 1) for i in range(LINE_POINTS)}
    points |= {last}
    if fitted["form"] == "piecewise":
        points |= set(fitted["nodes"][0])
    elif first < fitted["scale"] < last:
        points.add(fitted["scale"])
    ordered = sorted(point for point in points if first <= point <= last)
    return [
        [exp(x), s] for x, s in zip(ordered, predict(fitted, ordered), strict=True) if s is not None
    ]


def errors(
    steps: Sequence[Step], predicted: Sequence[float | None], mask: Sequence[bool]
) -> dict[str, Any]:
    """Return errors in saturation where every sample has the same total weight."""
    groups: dict[str, list[float]] = {}
    for step, value, used in zip(steps, predicted, mask, strict=True):
        if used and value is not None:
            groups.setdefault(step.sample, []).append(value - step.saturation)
    samples = [
        {
            "sample": name,
            "steps": len(values),
            "mae": sum(map(abs, values)) / len(values),
            "rmse": sqrt(sum(value * value for value in values) / len(values)),
            "bias": sum(values) / len(values),
        }
        for name, values in groups.items()
    ]
    count = len(samples)
    return {
        "mae": sum(item["mae"] for item in samples) / count if count else None,
        "rmse": sqrt(sum(item["rmse"] ** 2 for item in samples) / count) if count else None,
        "bias": sum(item["bias"] for item in samples) / count if count else None,
        "samples": samples,
    }


def _groups(data: Mapping[str, Any], steps: Sequence[Step], by: str) -> list[str]:
    """Return the sample or the well of every step."""
    if by == "sample":
        return [step.sample for step in steps]
    if by != "well":
        raise ValueError("Choose what is left out: a sample or a well.")
    wells = data["steps"].get("well")
    if wells is None or len(wells) != len(data["steps"]["sample"]):
        raise ValueError("The wells of the samples are not known.")
    known: dict[str, set[str]] = {}
    for step in steps:
        well = wells[step.row]
        if well is None or well == "":
            raise ValueError("Some samples have no well.")
        known.setdefault(step.sample, set()).add(str(well))
    if any(len(names) > 1 for names in known.values()):
        raise ValueError("One sample belongs to several wells.")
    return [str(wells[step.row]) for step in steps]


def _check_prediction(
    data: Mapping[str, Any],
    steps: Sequence[Step],
    fits: Sequence[tuple[Mapping[str, Any], Sequence[float | None]]],
    options: Mapping[str, Any],
    report: Callable[[int, int], Any] | None,
) -> dict[str, Any]:
    """Predict every sample or well by a fit that has not seen it."""
    by = data["leaveOut"]
    groups = _groups(data, steps, by)
    names = list(dict.fromkeys(groups))
    if len(names) < 2:
        raise ValueError("At least two samples or wells are needed to check the prediction.")
    predicted: list[list[float | None]] = [[None] * len(steps) for _ in fits]
    refused = []
    for index, name in enumerate(names):
        rest = [step for step, group in zip(steps, groups, strict=True) if group != name]
        own = [position for position, group in enumerate(groups) if group == name]
        for (whole, _), values in zip(fits, predicted, strict=True):
            try:
                fitted = fit(whole["form"], rest, **options)
            except ValueError as error:
                refused.append({"group": name, "form": whole["form"], "message": str(error)})
                continue
            first, last = (log(value) for value in fitted["range"])
            answer = predict(fitted, [steps[position].log_j for position in own])
            for position, value in zip(own, answer, strict=True):
                # The curve is not extended beyond the J of the samples it was fitted to.
                if first - 1e-9 <= steps[position].log_j <= last + 1e-9:
                    values[position] = value
        if report:
            report(index + 1, len(names))
    mask = [
        all(values[i] is not None for values in predicted)
        and all(values[i] is not None for _, values in fits)
        for i in range(len(steps))
    ]
    return {
        "by": by,
        "groups": len(names),
        "commonSteps": sum(mask),
        "refused": refused,
        "forms": [
            {
                "form": whole["form"],
                "predicted": values,
                "outside": sum(value is None for value in values),
                "errors": errors(steps, values, mask),
                # The fit on the same steps, so that the two errors can be compared.
                "fitErrors": errors(steps, calculated, mask),
            }
            for (whole, calculated), values in zip(fits, predicted, strict=True)
        ],
    }


def run(
    data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None
) -> dict[str, Any]:
    """Prepare the steps, fit the requested forms and compare them on common steps.

    With ``leaveOut`` the prediction for a new sample or well is checked as well. Every fit is
    then repeated without it, and ``report`` is told how many are done.
    """
    forms = list(dict.fromkeys(data.get("forms") or ()))
    if not forms:
        raise ValueError("Choose at least one form of the common curve.")
    prepared = prepare(data)
    steps: list[Step] = prepared.pop("steps")
    if not steps:
        raise ValueError("There are no usable steps.")
    log_j = [step.log_j for step in steps]
    options = {"lower": data.get("lowerLimit", 0.0), "knots": data.get("knots", 5)}
    results = []
    for form in forms:
        fitted = fit(form, steps, **options)
        results.append((fitted, predict(fitted, log_j)))
    mask = [all(values[i] is not None for _, values in results) for i in range(len(steps))]
    counts = Counter(item["reason"] for item in prepared["excludedSteps"])
    return {
        "version": FORMULA_VERSION,
        **prepared,
        "excludedStepCounts": dict(counts),
        "rows": [step.row for step in steps],
        "J": [exp(value) for value in log_j],
        "saturation": [step.saturation for step in steps],
        "common": mask,
        "commonSteps": sum(mask),
        "forms": [
            {
                "form": fitted["form"],
                "parameters": fitted["parameters"],
                "flags": fitted["flags"],
                "range": fitted["range"],
                "line": _line(fitted),
                "predicted": values,
                "outside": sum(value is None for value in values),
                "errors": errors(steps, values, mask),
            }
            for fitted, values in results
        ],
        **(
            {"prediction": _check_prediction(data, steps, results, options, report)}
            if data.get("leaveOut")
            else {}
        ),
    }
