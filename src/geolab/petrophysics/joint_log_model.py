"""Volumes of rock, shale and pores from several logs at once, with water saturation.

A second mineral can stand beside the rock. Every spare log can also be predicted from the others.

At every depth the volumes minimise the sum of squared differences between measured and
calculated logs, each divided by the uncertainty of its log. Volumes are from zero to one and
their sum is one. Saturation follows from resistivity by Simandoux (1963). Density is in kg/m3,
slowness in s/m, gamma ray in gAPI, resistivity in ohm-metres, everything else is a fraction.
Research model: equations and limits are described in docs/science/joint-log-model.md. Only the
standard library is used, so the same file runs in native Python and in the browser.
"""

from collections.abc import Callable, Mapping, Sequence
from itertools import combinations
from math import isfinite, sqrt
from typing import Any

FORMULA_VERSION = "joint-log-model-1"
LOGS = ("gammaRay", "density", "neutron", "slowness")
COMPONENTS = ("rock", "shale", "fluid")
WITH_MINERAL = ("rock", "mineral", "shale", "fluid")
# Shale and fluid are the last two with and without the second mineral.
_SHALE = -2
_FLUID = -1
# Weight of the statement "a volume is unknown by about 100", which keeps every system solvable.
_FAINT = 1e-4


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        return None
    return float(value)


def _positive(value: Any, name: str) -> float:
    number = _number(value)
    if number is None or number <= 0:
        raise ValueError(f"{name} must be a positive number.")
    return number


def _curve(values: Any, name: str, count: int | None = None) -> list[float | None]:
    numbers = [_number(value) for value in values or ()]
    if not numbers:
        raise ValueError(f"The curve is missing: {name}.")
    if count is not None and len(numbers) != count:
        raise ValueError("Curves must have the same number of depths.")
    return numbers


def percentile(values: list[float], share: float) -> float:
    """Return a percentile of sorted values with linear interpolation between neighbors."""
    place = share * (len(values) - 1)
    low = int(place)
    high = min(low + 1, len(values) - 1)
    return values[low] + (values[high] - values[low]) * (place - low)


def _summary(values: Sequence[float | None]) -> dict[str, float] | None:
    known = sorted(value for value in values if value is not None)
    if not known:
        return None
    return {
        "p10": percentile(known, 0.1),
        "median": percentile(known, 0.5),
        "p90": percentile(known, 0.9),
    }


def _solve(matrix: list[list[float]], right: list[float]) -> list[float]:
    """Solve a small symmetric positive system by elimination."""
    size = len(right)
    if size == 1:
        return [right[0] / matrix[0][0]]
    if size == 2:
        (a, b), (c, d) = matrix
        scale = a * d - b * c
        return [(right[0] * d - b * right[1]) / scale, (a * right[1] - c * right[0]) / scale]
    rows = [[*row, value] for row, value in zip(matrix, right, strict=True)]
    for step in range(size):
        for below in range(step + 1, size):
            factor = rows[below][step] / rows[step][step]
            for column in range(step, size + 1):
                rows[below][column] -= factor * rows[step][column]
    answer = [0.0] * size
    for step in reversed(range(size)):
        rest = sum(rows[step][column] * answer[column] for column in range(step + 1, size))
        answer[step] = (rows[step][size] - rest) / rows[step][step]
    return answer


def _faces(count: int) -> list[tuple[int, ...]]:
    """Return sets of components that are present. The full set comes first."""
    return [
        face for size in range(count, 0, -1) for face in combinations(range(count), size)
    ]


_FACES = {count: _faces(count) for count in (len(COMPONENTS), len(WITH_MINERAL))}


def nearest_volumes(rows: list[list[float]], values: list[float]) -> tuple[list[float], bool]:
    """Return volumes that fit ``rows`` x = ``values`` best, and whether one of them is zero.

    Everything is already divided by uncertainties. Volumes are not negative and their sum is
    one. The best point lies inside one of the faces of this region, so every face is tried
    until the whole region itself gives the answer.
    """
    best: list[float] | None = None
    least = 0.0
    count = len(rows[0])
    for face in _FACES[count]:
        base, *others = face
        volumes = [0.0] * count
        if others:
            slopes = [[row[item] - row[base] for item in others] for row in rows]
            rest = [value - row[base] for row, value in zip(rows, values, strict=True)]
            size = range(len(others))
            matrix = [[sum(s[i] * s[j] for s in slopes) for j in size] for i in size]
            right = [sum(s[i] * r for s, r in zip(slopes, rest, strict=True)) for i in size]
            if len(face) < count:
                # An edge of the region can have equal properties at both ends.
                for i in size:
                    matrix[i][i] += 1e-12
            shares = _solve(matrix, right)
            volumes[base] = 1 - sum(shares)
            for item, share in zip(others, shares, strict=True):
                volumes[item] = share
        else:
            volumes[base] = 1.0
        if min(volumes) < 0:
            continue
        if len(face) == count:
            return volumes, False
        misfit = _misfit(rows, values, volumes)
        if best is None or misfit < least:
            best, least = volumes, misfit
    assert best is not None
    return best, True


def _misfit(rows: list[list[float]], values: list[float], volumes: list[float]) -> float:
    total = 0.0
    for row, value in zip(rows, values, strict=True):
        calculated = 0.0
        for response, volume in zip(row, volumes, strict=True):
            calculated += response * volume
        total += (value - calculated) ** 2
    return total


def volume_uncertainties(rows: list[list[float]]) -> list[float]:
    """Return standard deviations of volumes that follow from uncertainties of the logs.

    They are the same at every depth where no volume is zero. Errors of the properties
    themselves are not included.
    """
    count = len(rows[0])
    slopes = [[row[item] - row[0] for item in range(1, count)] for row in rows]
    size = range(count - 1)
    matrix = [
        [sum(s[i] * s[j] for s in slopes) + (_FAINT if i == j else 0) for j in size] for i in size
    ]
    inverse = [_solve(matrix, [float(i == j) for j in size]) for i in size]
    first = sum(sum(line) for line in inverse)
    return [sqrt(first), *(sqrt(inverse[i][i]) for i in size)]


class _Resistivity:
    """Simandoux with fixed values of water and shale."""

    def __init__(self, given: Mapping[str, Any]):
        self.a = _positive(given.get("a"), "The factor a")
        self.m = _positive(given.get("m"), "The exponent m")
        self.n = _positive(given.get("n"), "The exponent n")
        self.water = _positive(given.get("waterResistivity"), "Water resistivity")
        self.clay = _positive(given.get("shaleResistivity"), "Shale resistivity")

    def full(self, shale: float, porosity: float) -> float:
        """Return conductivity of the rock when water fills all the pores."""
        return porosity**self.m / (self.a * self.water) + shale / self.clay

    def saturation(self, measured: float, shale: float, porosity: float) -> float | None:
        """Return the only positive root. ``measured`` is conductivity."""
        sand = porosity**self.m / (self.a * self.water)
        if sand <= 0:
            return None
        part = shale / self.clay
        if self.n == 2:
            return 2 * measured / (part + sqrt(part * part + 4 * sand * measured))
        low, high = 0.0, (measured / sand) ** (1 / self.n)
        for _ in range(200):
            middle = (low + high) / 2
            if middle in (low, high):
                break
            if sand * middle**self.n + part * middle < measured:
                low = middle
            else:
                high = middle
        return (low + high) / 2

    def limited(
        self,
        rows: list[list[float]],
        values: list[float],
        volumes: list[float],
        measured: float,
        uncertainty: float,
    ) -> tuple[list[float], bool]:
        """Return the best volumes when saturation must not be above one.

        Full of water, the rock conducts less than measured at ``volumes``. The lack becomes one
        more log. It is not linear, so it is replaced by its tangent and the volumes are solved
        again until they stop.
        """
        scale = uncertainty * measured

        def total(point: list[float]) -> float:
            lack = max(0.0, measured - self.full(point[_SHALE], point[_FLUID]))
            return _misfit(rows, values, point) + (lack / scale) ** 2

        # Where pores are absent the tangent says nothing, so the search also starts from
        # porosity that would explain the reading without shale.
        pores = min(1.0, (measured * self.a * self.water) ** (1 / self.m))
        starts = [volumes]
        if volumes[_FLUID] < 0.5 * pores:
            solid = 1 - volumes[_FLUID]
            share = (1 - pores) / solid if solid > 0 else 0.0
            starts.append([*(volume * share for volume in volumes[:_FLUID]), pores])
        found: tuple[float, list[float], bool] | None = None
        for start in starts:
            point, value, edge = start, total(start), min(start) <= 0
            for _ in range(60):
                porosity = max(point[_FLUID], 1e-9)
                slope = self.m * porosity ** (self.m - 1) / (self.a * self.water)
                conductivity = self.full(point[_SHALE], porosity)
                extra = [0.0] * len(volumes)
                extra[_SHALE], extra[_FLUID] = 1 / self.clay / scale, slope / scale
                wanted = (measured - conductivity + slope * porosity) / scale
                wanted += point[_SHALE] / self.clay / scale
                target, zero = nearest_volumes([*rows, extra], [*values, wanted])
                step, moved = 1.0, None
                while step > 1e-6:
                    trial = [p + step * (q - p) for p, q in zip(point, target, strict=True)]
                    after = total(trial)
                    if after < value:
                        moved = trial
                        break
                    step /= 2
                if moved is None:
                    break
                gain = value - after
                point, value, edge = moved, after, zero and step == 1
                if gain <= 1e-10 * (1 + value):
                    break
            if found is None or value < found[0]:
                found = (value, point, edge)
        assert found is not None
        return found[1], found[2]


def _properties(
    data: Mapping[str, Any], logs: Sequence[str], components: Sequence[str]
) -> dict[str, list[float]]:
    """Return properties of every component for the chosen logs."""
    given = data.get("properties") or {}
    table: dict[str, list[float]] = {}
    for log in logs:
        row = []
        for component in components:
            value = _number((given.get(component) or {}).get(log))
            if value is None:
                raise ValueError(f"The property is missing: {component}, {log}.")
            if log in ("density", "slowness") and value <= 0:
                raise ValueError("Density and slowness must be positive.")
            row.append(value)
        table[log] = row
    return table


def predict_log(data: Mapping[str, Any], log: str) -> dict[str, Any]:
    """Calculate the model without ``log`` and compare the log it predicts with the measured one.

    Differences are predicted minus measured, in the unit of Core.
    """
    rest = {name: curve for name, curve in data["logs"].items() if name != log}
    plain = {**data, "logs": rest, "check": False}
    # Resistivity acts on the volumes only through the limit.
    if (data.get("resistivity") or {}).get("limit") is not True:
        plain.pop("resistivity", None)
    try:
        result = run(plain)
    except ValueError as error:
        return {"log": log, "predicted": None, "problem": str(error)}
    components = WITH_MINERAL if result["mineral"] is not None else COMPONENTS
    row = _properties(data, [log], components)[log]
    shares = [result[_SERIES[name]] for name in components]
    measured = _curve(data["logs"][log]["values"], log)
    predicted: list[float | None] = []
    differences = []
    for depth, value in enumerate(measured):
        point = [series[depth] for series in shares]
        if None in point:
            predicted.append(None)
            continue
        expected = sum(response * volume for response, volume in zip(row, point, strict=True))
        predicted.append(expected)
        if value is not None:
            differences.append(expected - value)
    return {
        "log": log,
        "predicted": predicted,
        "used": len(differences),
        "difference": _summary(differences),
    }


_SERIES = {"rock": "rock", "mineral": "mineral", "shale": "shaleVolume", "fluid": "porosity"}


def run(data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None) -> dict[str, Any]:
    """Calculate every depth in the order of the input.

    ``logs`` holds curves and their uncertainties, ``properties`` the readings in pure rock,
    shale and fluid, and in the second ``mineral`` when it is given. ``resistivity`` is optional: without it there is no saturation. With
    ``limit`` true saturation above one is not allowed and resistivity changes the volumes.
    With ``check`` true every log is also predicted from the others.
    """
    given = data.get("logs") or {}
    logs = [name for name in LOGS if given.get(name) is not None]
    if len(logs) != len(given):
        raise ValueError("Unknown log of the joint model.")
    mineral = (data.get("properties") or {}).get("mineral") is not None
    components = WITH_MINERAL if mineral else COMPONENTS
    spare = len(logs) - (len(components) - 1)
    if spare < 0:
        need = "three logs for two minerals" if mineral else "two logs for rock"
        raise ValueError(f"The model needs at least {need}, shale and pores.")
    curves: list[list[float | None]] = []
    sigmas: list[float] = []
    for name in logs:
        curves.append(_curve(given[name].get("values"), name, len(curves[0]) if curves else None))
        sigmas.append(_positive(given[name].get("uncertainty"), "The uncertainty of a log"))
    count = len(curves[0])
    properties = _properties(data, logs, components)
    rows = [[v / sigma for v in properties[name]] for name, sigma in zip(logs, sigmas, strict=True)]
    deviations = volume_uncertainties(rows)
    vague = [name for name, value in zip(components, deviations, strict=True) if value >= 1]
    if vague:
        raise ValueError(f"The chosen logs cannot tell these components apart: {', '.join(vague)}.")
    large = _positive(data.get("largeMisfit"), "The limit of misfit")

    electric = data.get("resistivity")
    limit = electric is not None and electric.get("limit") is True
    equation = _Resistivity(electric.get("parameters") or {}) if electric is not None else None
    readings: list[float | None] = [None] * count
    if electric is not None:
        readings = _curve(electric.get("values"), "resistivity", count)
    doubt = _positive(electric.get("uncertainty"), "The uncertainty of resistivity") if limit else 1

    volumes: dict[str, list[float | None]] = {name: [] for name in components}
    saturation: list[float | None] = []
    free: list[float | None] = []
    misfits: list[float | None] = []
    calculated: dict[str, list[float | None]] = {name: [] for name in logs}
    squares = [0.0] * len(logs)
    reasons: dict[str, int] = {}
    waterless: dict[str, int] = {}
    boundary = limited = 0
    empty = (*volumes.values(), *calculated.values(), saturation, free, misfits)

    def leave(where: dict[str, int], reason: str) -> None:
        where[reason] = where.get(reason, 0) + 1

    for depth in range(count):
        measured = [curve[depth] for curve in curves]
        resistivity = readings[depth]
        reason = None
        if None in measured:
            reason = f"missing_{logs[measured.index(None)]}"
        elif limit and (resistivity is None or resistivity <= 0):
            reason = "missing_resistivity" if resistivity is None else "resistivity_not_positive"
        if reason is not None:
            for series in empty:
                series.append(None)
            leave(reasons, reason)
            continue
        values = [value / sigma for value, sigma in zip(measured, sigmas, strict=True)]
        point, edge = nearest_volumes(rows, values)
        free.append(point[_FLUID])
        water = None
        if equation is not None:
            if resistivity is None:
                leave(waterless, "missing_resistivity")
            elif resistivity <= 0:
                leave(waterless, "resistivity_not_positive")
            else:
                conductivity = 1 / resistivity
                if limit and equation.full(point[_SHALE], point[_FLUID]) < conductivity:
                    point, edge = equation.limited(rows, values, point, conductivity, doubt)
                    limited += 1
                water = equation.saturation(conductivity, point[_SHALE], point[_FLUID])
                if water is None:
                    leave(waterless, "no_pores")
                elif limit:
                    # What is left is the misfit of resistivity itself.
                    water = min(water, 1.0)
        boundary += edge
        saturation.append(water)
        for name, volume in zip(components, point, strict=True):
            volumes[name].append(volume)
        total = 0.0
        for index, (name, row, sigma) in enumerate(zip(logs, rows, sigmas, strict=True)):
            value = sum(response * volume for response, volume in zip(row, point, strict=True))
            calculated[name].append(value * sigma)
            square = (values[index] - value) ** 2
            squares[index] += square
            total += square
        misfits.append(total / spare if spare else None)
    used = count - sum(reasons.values())
    if not used:
        raise ValueError("No depth of the interval has readings of all chosen logs.")
    errors = {name: sqrt(square / used) for name, square in zip(logs, squares, strict=True)}
    result: dict[str, Any] = {
        "version": FORMULA_VERSION,
        "logs": logs,
        "rock": volumes["rock"],
        "mineral": volumes.get("mineral"),
        "shaleVolume": volumes["shale"],
        "porosity": volumes["fluid"],
        "calculated": calculated,
        "misfit": misfits if spare else None,
        "used": used,
        "boundary": boundary,
        "largeMisfit": sum(v > large for v in misfits if v is not None) if spare else None,
        # In uncertainties of the log: one means a difference that was expected.
        "errors": errors,
        "worst": max(logs, key=lambda name: errors[name]) if spare else None,
        "uncertainties": {"shaleVolume": deviations[_SHALE], "porosity": deviations[_FLUID]},
        "excludedCounts": reasons,
        "summary": {
            "shaleVolume": _summary(volumes["shale"]),
            "porosity": _summary(volumes["fluid"]),
            "saturation": _summary(saturation),
            "misfit": _summary(misfits),
        },
    }
    if mineral:
        result["uncertainties"]["mineral"] = deviations[1]
        result["summary"]["mineral"] = _summary(volumes["mineral"])
    if data.get("check") is True and spare:
        result["checks"] = [predict_log(data, name) for name in logs]
    if equation is not None:
        result["saturation"] = saturation
        result["saturationExcludedCounts"] = waterless
        result["aboveOne"] = sum(value is not None and value > 1 for value in saturation)
    if limit:
        result["limited"] = limited
        result["porosityWithoutLimit"] = free
        result["summary"]["porosityWithoutLimit"] = _summary(free)
    return result
