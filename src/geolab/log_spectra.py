"""NMR relaxation spectra assembled from ordinary columns of one log file.

`log_spectra.ts` implements the same contract; both run on `tests/fixtures/log_spectra.json`.
A spectrum points to its columns and keeps no copy of the samples. Nothing here decides for a
person whether columns are cumulative or which relaxation times they cover.
"""

import math
import re
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import pairwise
from statistics import median
from typing import Literal

from geolab.well_logs import LogCurve, LogSet

ProblemCode = Literal["columns", "units", "decreasing", "edge-count", "edge-value", "edge-order"]
SpectrumKind = Literal["cumulative", "separate"]
_MESSAGES: dict[str, str] = {
    "columns": "A spectrum needs at least two different columns of the file.",
    "units": "The columns have different units.",
    "decreasing": "Cumulative columns decrease at a depth.",
    "edge-count": "The number of boundaries does not match the number of columns.",
    "edge-value": "Boundaries are positive numbers.",
    "edge-order": "Boundaries increase from the shortest time to the longest.",
}


class SpectrumError(ValueError):
    def __init__(self, code: ProblemCode, depth_m: float | None = None):
        super().__init__(_MESSAGES[code] if depth_m is None else f"{depth_m} m: {_MESSAGES[code]}")
        self.code = code
        self.depth_m = depth_m


@dataclass(frozen=True)
class LogSpectrum:
    name: str
    # Positions of the curves, from the shortest relaxation time to the longest.
    positions: tuple[int, ...]
    kind: SpectrumKind
    # Unit of the amplitudes, as written in the file.
    unit: str
    # One more boundary than there are bins, ms. Only the first may be None.
    # None when they are not known.
    edges_ms: tuple[float | None, ...] | None = None
    # Position of the porosity curve the columns were compared with.
    porosity: int | None = None


@dataclass(frozen=True)
class Difference:
    median: float
    max: float


@dataclass(frozen=True)
class PorosityComparison:
    depths: int
    last: Difference | None
    sum: Difference | None


def _columns(logs: LogSet, positions: Sequence[int]) -> list[LogCurve]:
    by_position = {curve.position: curve for curve in logs.curves}
    if (
        len(positions) < 2
        or len(set(positions)) != len(positions)
        or any(position not in by_position for position in positions)
    ):
        raise SpectrumError("columns")
    return [by_position[position] for position in positions]


def suggest_spectra(logs: LogSet) -> list[tuple[str, tuple[int, ...]]]:
    """Find columns whose names differ only by consecutive final numbers and whose units agree."""
    groups: dict[str, list[tuple[int, LogCurve]]] = {}
    for curve in logs.curves:
        found = re.fullmatch(r"(.*[^0-9])([0-9]{1,4})", curve.name)
        if found:
            groups.setdefault(found[1], []).append((int(found[2]), curve))
    suggestions = []
    for name, group in groups.items():
        group.sort(key=lambda item: item[0])
        first, unit = group[0][0], group[0][1].unit
        if len(group) > 2 and all(
            number == first + i and curve.unit == unit for i, (number, curve) in enumerate(group)
        ):
            suggestions.append((name, tuple(curve.position for _, curve in group)))
    return suggestions


def first_decrease(logs: LogSet, positions: Sequence[int]) -> float | None:
    """Return the first depth in the file where a column is less than the one before it."""
    columns = _columns(logs, positions)
    for depth, *row in zip(logs.depths_m, *(column.values for column in columns), strict=True):
        if any(after < before for before, after in pairwise(row)):
            return depth
    return None


def compare_porosity(logs: LogSet, positions: Sequence[int], porosity: int) -> PorosityComparison:
    """Compare the last column and the sum with a porosity curve where all of them have values."""
    columns = _columns(logs, positions)
    curve = next((item for item in logs.curves if item.position == porosity), None)
    if curve is None:
        raise SpectrumError("columns")
    if any(column.unit.lower() != curve.unit.lower() for column in columns):
        raise SpectrumError("units")
    last, total = [], []
    for expected, *row in zip(curve.values, *(column.values for column in columns), strict=True):
        amount = sum(row)
        if math.isnan(amount + expected):
            continue
        last.append(abs(row[-1] - expected))
        total.append(abs(amount - expected))
    if not last:
        return PorosityComparison(0, None, None)
    return PorosityComparison(
        len(last), Difference(median(last), max(last)), Difference(median(total), max(total))
    )


def check_edges(edges: Sequence[float | None], bins: int) -> None:
    if len(edges) != bins + 1:
        raise SpectrumError("edge-count")
    for i, edge in enumerate(edges):
        if i > 0 if edge is None else not (math.isfinite(edge) and edge > 0):
            raise SpectrumError("edge-value")
    if any(before is not None and after <= before for before, after in pairwise(edges)):
        raise SpectrumError("edge-order")


def build_spectrum(
    logs: LogSet,
    name: str,
    positions: Sequence[int],
    kind: SpectrumKind,
    edges_ms: Sequence[float | None] | None = None,
    porosity: int | None = None,
) -> LogSpectrum:
    """Check what a person has chosen. The kind and the boundaries are never filled in."""
    if kind not in ("cumulative", "separate"):
        raise ValueError(f"unknown spectrum kind: {kind}")
    columns = _columns(logs, positions)
    unit = columns[0].unit
    if any(column.unit != unit for column in columns):
        raise SpectrumError("units")
    if porosity is not None and all(curve.position != porosity for curve in logs.curves):
        raise SpectrumError("columns")
    if edges_ms is not None:
        check_edges(edges_ms, len(positions))
        edges_ms = tuple(edges_ms)
    if kind == "cumulative":
        depth = first_decrease(logs, positions)
        if depth is not None:
            raise SpectrumError("decreasing", depth)
    return LogSpectrum(name, tuple(positions), kind, unit, edges_ms, porosity)


def spectrum_at(logs: LogSet, spectrum: LogSpectrum, row: int) -> list[float] | None:
    """Return amplitudes of the bins at one depth, or None when any column has no value there."""
    values = [column.values[row] for column in _columns(logs, spectrum.positions)]
    if any(math.isnan(value) for value in values):
        return None
    if spectrum.kind == "separate":
        return values
    return [value - before for before, value in zip([0.0, *values], values, strict=False)]


def bin_decades(spectrum: LogSpectrum) -> list[float]:
    """Widths of the bins in decades. NaN for an open bin and when boundaries are not known."""
    edges = spectrum.edges_ms
    if edges is None:
        return [math.nan] * len(spectrum.positions)
    return [math.nan if a is None else math.log10(b / a) for a, b in pairwise(edges)]
