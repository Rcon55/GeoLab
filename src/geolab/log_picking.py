"""Bed boundaries that a person marks on a log, and readings of curves in beds.

`log_picking.ts` implements the same rules; both run on `tests/fixtures/log_picking.json`.
N boundaries make N - 1 beds. Nothing lies above the first boundary or below the last one.
Depths are metres on the scale of the log file. No function changes its arguments or the curves.
"""

from collections.abc import Sequence
from dataclasses import dataclass, replace
from itertools import pairwise
from math import exp, fsum, isfinite, log, log10


class PickingError(ValueError):
    """A boundary that cannot stand where it was asked for."""


@dataclass(frozen=True)
class Boundary:
    id: str
    depth: float


@dataclass(frozen=True)
class Bed:
    """A bed between two boundaries. Its properties follow the identity, not the number."""

    id: str
    name: str = ""
    rock: str | None = None
    note: str = ""
    skip: bool = False


@dataclass(frozen=True)
class Layers:
    boundaries: tuple[Boundary, ...] = ()
    beds: tuple[Bed, ...] = ()


def check_layers(layers: Layers) -> None:
    """Refuse a wrong count, a wrong order and repeated identities."""
    boundaries, beds = layers.boundaries, layers.beds
    if len(beds) != max(0, len(boundaries) - 1):
        raise PickingError("Every two neighbouring boundaries hold one bed.")
    if not all(isfinite(item.depth) for item in boundaries) or any(
        below.depth <= above.depth for above, below in pairwise(boundaries)
    ):
        raise PickingError("Boundaries go down without repeated depths.")
    for items in (boundaries, beds):
        if len({item.id for item in items}) != len(items):
            raise PickingError("Two boundaries or two beds share one identity.")


def _index(layers: Layers, boundary: str) -> int:
    for index, item in enumerate(layers.boundaries):
        if item.id == boundary:
            return index
    raise PickingError("There is no such boundary.")


def add_boundary(layers: Layers, depth: float, boundary: str, bed: str) -> Layers:
    """Add a boundary. Inside a bed the upper part keeps the bed and the lower one is new.

    The new lower part takes the lithology and the mark that leaves it out. Name and note stay above.
    """
    if not isfinite(depth):
        raise PickingError("The depth is not a number.")
    if any(item.depth == depth for item in layers.boundaries):
        raise PickingError("There is a boundary at this depth.")
    at = sum(item.depth < depth for item in layers.boundaries)
    boundaries = (*layers.boundaries[:at], Boundary(boundary, depth), *layers.boundaries[at:])
    beds = layers.beds
    if 0 < at < len(layers.boundaries):
        upper = beds[at - 1]
        beds = (*beds[:at], Bed(bed, rock=upper.rock, skip=upper.skip), *beds[at:])
    elif layers.boundaries:
        beds = (Bed(bed), *beds) if at == 0 else (*beds, Bed(bed))
    return Layers(boundaries, beds)


def move_boundary(layers: Layers, boundary: str, depth: float) -> Layers:
    """Move a boundary between its neighbours. It never passes them."""
    at, items = _index(layers, boundary), layers.boundaries
    above = items[at - 1].depth if at else float("-inf")
    below = items[at + 1].depth if at + 1 < len(items) else float("inf")
    if not isfinite(depth) or not above < depth < below:
        raise PickingError("A boundary stays between its neighbours.")
    return replace(layers, boundaries=(*items[:at], Boundary(boundary, depth), *items[at + 1 :]))


def remove_boundary(layers: Layers, boundary: str) -> Layers:
    """Remove a boundary. Two beds become one with the properties of the upper bed."""
    at = _index(layers, boundary)
    # The first boundary takes the first bed with it, any other one the bed below or the last bed.
    gone = min(at, len(layers.beds) - 1)
    return _without(layers, at, gone)


def merge_boundary(layers: Layers, boundary: str, neighbour: str) -> Layers:
    """Remove a boundary that was brought to its neighbour, with the bed between them."""
    at, other = _index(layers, boundary), _index(layers, neighbour)
    if abs(at - other) != 1:
        raise PickingError("Only neighbouring boundaries merge.")
    return _without(layers, at, min(at, other))


def _without(layers: Layers, boundary: int, bed: int) -> Layers:
    return Layers(
        tuple(item for index, item in enumerate(layers.boundaries) if index != boundary),
        tuple(item for index, item in enumerate(layers.beds) if index != bed),
    )


def snap_depth(
    depths: Sequence[float],
    values: Sequence[float | None],
    depth: float,
    reach: float,
    logarithmic: bool = False,
) -> float:
    """Find the steepest place of a curve within `reach` metres of a depth.

    A place lies halfway between two samples. Its change is the difference between the mean of two
    samples above and the mean of two samples below, of logarithms where the scale is logarithmic.
    A place with a missing sample, or a not positive one on a logarithmic scale, is left out.
    Without any change nearby the depth stays as it was. Equal changes prefer the nearer place,
    then the shallower one.
    """

    def value(index: int) -> float | None:
        found = values[index]
        if found is None or not isfinite(found) or (logarithmic and found <= 0):
            return None
        return log10(found) if logarithmic else found

    best, result = 0.0, depth
    for index in range(2, len(depths) - 1):
        place = (depths[index - 1] + depths[index]) / 2
        if abs(place - depth) > reach:
            continue
        around = [value(at) for at in range(index - 2, index + 2)]
        if None in around:
            continue
        first, second, third, fourth = around
        change = abs((third + fourth) / 2 - (first + second) / 2)
        # Rounding must not choose between equal changes.
        margin = 1e-9 * max(change, best)
        nearer = (abs(place - depth), place) < (abs(result - depth), result)
        if change > best + margin or (best and abs(change - best) <= margin and nearer):
            best, result = change, place
    return result


METHODS = ("mean", "median", "minimum", "maximum", "geometric")
# Binary fractions must not leave out a sample that lies exactly on the edge.
EDGE = 1e-6


@dataclass(frozen=True)
class Reading:
    """One value for a bed in the unit of the curve, or the reason why there is none."""

    value: float | None = None
    count: int = 0
    nonpositive: int = 0
    depth: float | None = None
    problem: str | None = None


def take_reading(
    depths: Sequence[float],
    values: Sequence[float | None],
    top: float,
    base: float,
    inset: float,
    method: str,
) -> Reading:
    """Read a curve in a bed from samples not closer than `inset` metres to its boundaries.

    Both edges of the inner interval belong to it. Without an inset a sample on the base belongs to
    the bed below. Missing samples are not counted and never become zero. The inset is never made
    smaller: a bed thinner than two insets has no reading. `depth` is the place of the lowest or
    the highest sample, the shallower one of equal samples. A geometric mean is refused when any
    sample is zero or negative.
    """
    if method not in METHODS:
        raise PickingError("Unknown way to take a reading.")
    if not isfinite(inset) or inset < 0 or not isfinite(top) or not isfinite(base) or base <= top:
        raise PickingError("A bed has its top above its base, and an inset is not negative.")
    first, last = top + inset - EDGE, base - inset + (EDGE if inset else -EDGE)
    if base - top < 2 * inset - EDGE:
        return Reading(problem="thin")
    inside = [at for at, depth in enumerate(depths) if first <= depth <= last]
    if not inside:
        return Reading(problem="outside")
    found = [(values[at], depths[at]) for at in inside if values[at] is not None]
    found = [(value, depth) for value, depth in found if isfinite(value)]
    if not found:
        return Reading(problem="missing")
    numbers, count = sorted(value for value, _ in found), len(found)
    nonpositive = sum(value <= 0 for value in numbers)
    if method == "geometric":
        if nonpositive:
            return Reading(None, count, nonpositive, problem="nonpositive")
        return Reading(exp(fsum(map(log, numbers)) / count), count)
    if method in ("minimum", "maximum"):
        value = numbers[0 if method == "minimum" else -1]
        place = min(depth for item, depth in found if item == value)
        return Reading(value, count, nonpositive, place)
    if method == "median":
        return Reading((numbers[(count - 1) // 2] + numbers[count // 2]) / 2, count, nonpositive)
    return Reading(fsum(numbers) / count, count, nonpositive)
