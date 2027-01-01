"""Permeability from nuclear magnetic resonance logs by Timur and Coates and by SDR.

Bound fluid and mean T2 come from curves or from a T2 spectrum. Porosity and bound fluid are fractions of rock volume, relaxation times are in milliseconds, permeability is returned
in m². Research model: equations and limits are described in docs/science/nmr-permeability.md. Only
the standard library is used, so the same file runs in native Python and in the browser.
"""

from collections.abc import Callable, Mapping, Sequence
from itertools import pairwise
from math import exp, isfinite, log
from typing import Any

FORMULA_VERSION = "nmr-permeability-1"
MILLIDARCY = 9.869233e-16
BASES = ("total", "effective")
EQUATIONS = ("coates", "sdr")


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        return None
    return float(value)


def _positive(value: Any, name: str) -> float:
    number = _number(value)
    if number is None or number <= 0:
        raise ValueError(f"{name} must be a positive number.")
    return number


def timur_coates(
    porosity: float, bound: float, coefficient: float = 10.0, m: float = 4.0, n: float = 2.0
) -> float:
    """Return k in m². The usual form is k[mD] = (porosity[%] / C)^m (free / bound)^n."""
    free = porosity - bound
    if not (0 < bound < porosity < 1 and coefficient > 0):
        raise ValueError("Bound fluid must be above zero and below porosity.")
    return (100 * porosity / coefficient) ** m * (free / bound) ** n * MILLIDARCY


def sdr(
    porosity: float, relaxation: float, coefficient: float = 4.0, m: float = 4.0, n: float = 2.0
) -> float:
    """Return k in m². The usual form is k[mD] = a porosity^m T2LM[ms]^n, porosity is a fraction."""
    if not (0 < porosity < 1 and relaxation > 0 and coefficient > 0):
        raise ValueError("Porosity must be between zero and one, and T2 must be positive.")
    return coefficient * porosity**m * relaxation**n * MILLIDARCY


def shares_below(edges: Sequence[float | None], cutoff: float) -> list[float]:
    """Return the share of every bin that is shorter than the cutoff, by logarithmic width."""
    first = edges[1] if edges[0] is None else edges[0]
    if not first <= cutoff <= edges[-1]:
        raise ValueError("The cutoff must be inside the known relaxation times of the spectrum.")
    shares = []
    for low, high in pairwise(edges):
        if high <= cutoff:
            shares.append(1.0)
        elif low is None or low >= cutoff:
            shares.append(0.0)
        else:
            shares.append(log(cutoff / low) / log(high / low))
    return shares


def _check_edges(values: Any, bins: int) -> list[float | None]:
    edges = list(values or ())
    known = [_number(edge) for edge in edges]
    if len(edges) != bins + 1 or bins < 2:
        raise ValueError("The boundaries of the spectrum do not match its bins.")
    if any(edge is None for edge in known[1:]) or (known[0] is None and edges[0] is not None):
        raise ValueError("The boundaries of the spectrum must be numbers.")
    rising = [edge for edge in known if edge is not None]
    if rising[0] <= 0 or any(after <= before for before, after in pairwise(rising)):
        raise ValueError("The boundaries of the spectrum must be positive and increase.")
    return known


def _curve(data: Mapping[str, Any], name: str) -> list[float | None]:
    values = [_number(value) for value in data.get(name) or ()]
    if not values:
        raise ValueError(f"The curve is missing: {name}.")
    return values


def _divided(shares: Sequence[float]) -> int | None:
    return next((index for index, share in enumerate(shares) if 0 < share < 1), None)


def _columns(spectrum: Mapping[str, Any]) -> list[list[float | None]]:
    columns = [[_number(value) for value in column] for column in spectrum.get("columns") or ()]
    if not columns or not columns[0] or any(len(item) != len(columns[0]) for item in columns):
        raise ValueError("The spectrum needs bins with the same number of depths.")
    return columns


def _incomplete(bins: Sequence[float | None]) -> str | None:
    if any(value is None for value in bins):
        return "missing_spectrum"
    return "negative_amplitude" if min(bins) < 0 else None


def fluids(spectrum: Mapping[str, Any], basis: str) -> dict[str, Any]:
    """Return porosity and bound fluid of every depth, with reasons for depths without them.

    ``columns`` hold separate amplitudes as fractions, one list for each bin. Effective porosity
    leaves out the bins below ``clayCutoff`` and needs it.
    """
    columns = _columns(spectrum)
    edges = _check_edges(spectrum.get("edges"), len(columns))
    cutoff = _positive(spectrum.get("cutoff"), "The cutoff of bound fluid")
    below = shares_below(edges, cutoff)
    clay = [0.0] * len(columns)
    if basis == "effective":
        clay_cutoff = _positive(spectrum.get("clayCutoff"), "The cutoff of clay water")
        if clay_cutoff >= cutoff:
            raise ValueError("The cutoff of clay water must be less than that of bound fluid.")
        clay = shares_below(edges, clay_cutoff)
    porosity: list[float | None] = []
    bound: list[float | None] = []
    problems: list[str | None] = []
    for bins in zip(*columns, strict=True):
        problem = _incomplete(bins)
        problems.append(problem)
        if problem is not None:
            porosity.append(None)
            bound.append(None)
            continue
        held = sum(value * share for value, share in zip(bins, clay, strict=True))
        porosity.append(sum(bins) - held)
        bound.append(sum(value * share for value, share in zip(bins, below, strict=True)) - held)
    return {
        "porosity": porosity,
        "bound": bound,
        "problems": problems,
        "dividedBin": _divided(below),
        "dividedClayBin": _divided(clay),
    }


def mean_relaxation(spectrum: Mapping[str, Any]) -> dict[str, Any]:
    """Return total porosity and the logarithmic mean T2 in ms of every depth.

    Every bin stands at the middle of its boundaries on the logarithmic scale. An open first bin
    has no middle, so ``firstEdge`` must give its lower boundary.
    """
    columns = _columns(spectrum)
    edges = _check_edges(spectrum.get("edges"), len(columns))
    if edges[0] is None:
        edges[0] = _positive(spectrum.get("firstEdge"), "The lower boundary of the first bin")
        if edges[0] >= edges[1]:
            raise ValueError("The lower boundary of the first bin must be less than the upper one.")
    middles = [(log(low) + log(high)) / 2 for low, high in pairwise(edges)]
    porosity: list[float | None] = []
    relaxation: list[float | None] = []
    problems: list[str | None] = []
    for bins in zip(*columns, strict=True):
        problem = _incomplete(bins)
        problems.append(problem)
        total = None if problem is not None else sum(bins)
        porosity.append(total)
        weighted = zip(bins, middles, strict=True)
        relaxation.append(exp(sum(v * t for v, t in weighted) / total) if total else None)
    return {"porosity": porosity, "relaxation": relaxation, "problems": problems}


def _reason(porosity: float | None, bound: float | None) -> str | None:
    """Return why a depth has no permeability. Nothing is cut or replaced by a small number."""
    if porosity is None:
        return "missing_porosity"
    if not 0 < porosity < 1:
        return "wrong_porosity"
    if bound is None:
        return "missing_bound"
    if bound <= 0:
        return "bound_not_positive"
    if bound >= porosity:
        return "no_free_fluid"
    return None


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


def _sdr_reason(porosity: float | None, relaxation: float | None) -> str | None:
    if porosity is None:
        return "missing_porosity"
    if not 0 < porosity < 1:
        return "wrong_porosity"
    if relaxation is None:
        return "missing_relaxation"
    return "relaxation_not_positive" if relaxation <= 0 else None


def _pair(data: Mapping[str, Any], name: str) -> dict[str, Any]:
    porosity, other = _curve(data, "porosity"), _curve(data, name)
    if len(porosity) != len(other):
        raise ValueError("Curves must have the same number of depths.")
    return {"porosity": porosity, name: other, "problems": [None] * len(porosity)}


def run(data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None) -> dict[str, Any]:
    """Calculate permeability for every depth in the order of the input.

    ``equation`` is ``coates`` or ``sdr``. The input has either ``spectrum`` or the curve
    ``porosity`` with ``bound`` for Coates or ``relaxation`` in ms for SDR. ``basis`` tells whether
    porosity holds clay water. Every depth gets a value or one reason.
    """
    equation = data.get("equation")
    if equation not in EQUATIONS:
        raise ValueError("Unknown equation of NMR permeability.")
    basis, given = data.get("basis"), data.get("parameters") or {}
    if basis not in BASES:
        raise ValueError("Tell whether porosity is total or effective.")
    coates, spectrum = equation == "coates", data.get("spectrum")
    name = "The coefficient C" if coates else "The coefficient a"
    coefficient = _positive(given.get("coefficient"), name)
    m = _positive(given.get("m"), "The exponent m")
    n = _positive(given.get("n"), "The exponent n")
    second = "bound" if coates else "relaxation"
    if spectrum is None:
        found = _pair(data, second)
    elif coates:
        found = fluids(spectrum, basis)
    elif basis == "effective":
        raise ValueError("Mean T2 of the whole spectrum belongs to total porosity.")
    else:
        found = mean_relaxation(spectrum)
    explain, equate = (_reason, timur_coates) if coates else (_sdr_reason, sdr)
    permeability: list[float | None] = []
    reasons: dict[str, int] = {}
    for phi, other, problem in zip(
        found["porosity"], found[second], found["problems"], strict=True
    ):
        reason = problem or explain(phi, other)
        if reason is not None:
            permeability.append(None)
            reasons[reason] = reasons.get(reason, 0) + 1
            continue
        permeability.append(equate(phi, other, coefficient, m, n))
    used = [index for index, value in enumerate(permeability) if value is not None]
    if not used:
        raise ValueError(
            "No depth of the interval has both bound and free fluid."
            if coates
            else "No depth of the interval has both porosity and mean T2."
        )

    def chosen(series: Sequence[float | None]) -> dict[str, float]:
        return _summary([series[index] for index in used])

    result = {
        "version": FORMULA_VERSION,
        "equation": equation,
        "basis": basis,
        "porosity": found["porosity"],
        "permeability": permeability,
        "used": len(used),
        "excludedCounts": reasons,
        "summary": chosen(permeability),
    }
    if not coates:
        relaxation = found["relaxation"]
        means = {"porosity": chosen(found["porosity"]), "relaxation": chosen(relaxation)}
        return {**result, "relaxation": relaxation, "means": means}
    pairs = zip(found["porosity"], found["bound"], strict=True)
    free = [None if phi is None or held is None else phi - held for phi, held in pairs]
    return {
        **result,
        "bound": found["bound"],
        "free": free,
        "dividedBin": found.get("dividedBin"),
        "dividedClayBin": found.get("dividedClayBin"),
        "fluids": {"bound": chosen(found["bound"]), "free": chosen(free)},
    }
