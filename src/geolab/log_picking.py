"""Beds that a person marks on a log, readings of curves, depth matching and stratigraphic tops.

`log_picking.ts` implements the same rules; both run on `tests/fixtures/log_picking.json`.
N boundaries make N - 1 beds. Nothing lies above the first boundary or below the last one.
Depths are metres on the scale of the log file. No function changes its arguments or the curves.
"""

from collections.abc import Mapping, Sequence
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


@dataclass(frozen=True)
class Tie:
    """A depth of the file and the depth where it belongs on the scale of the reference."""

    id: str
    source: float
    depth: float


def check_ties(ties: Sequence[Tie]) -> None:
    """Refuse ties that cross or repeat a depth, on either scale."""
    if not all(isfinite(tie.source) and isfinite(tie.depth) for tie in ties) or any(
        below.source <= above.source or below.depth <= above.depth
        for above, below in pairwise(ties)
    ):
        raise PickingError("Ties go down on both scales without repeated depths.")
    if len({tie.id for tie in ties}) != len(ties):
        raise PickingError("Two ties share one identity.")


def _between(pairs: Sequence[tuple[float, float]], value: float) -> float:
    """Translate linearly between pairs, with the shift of the outer pair beyond them."""
    if not pairs:
        return value
    at = sum(first <= value for first, _ in pairs)
    if at in (0, len(pairs)):
        first, second = pairs[0 if at == 0 else -1]
        return second + (value - first)
    (top, upper), (base, lower) = pairs[at - 1], pairs[at]
    return upper + (value - top) / (base - top) * (lower - upper)


def matched_depth(ties: Sequence[Tie], depth: float) -> float:
    """Depth of a sample of the file after matching. A shift down is positive.

    Between two ties a curve stretches evenly. Above the first tie and below the last one the shift
    stays the same, so one tie moves the whole curve. Without ties nothing moves.
    """
    return _between([(tie.source, tie.depth) for tie in ties], depth)


def source_depth(ties: Sequence[Tie], depth: float) -> float:
    """Depth of the file that stands at a depth after matching."""
    return _between([(tie.depth, tie.source) for tie in ties], depth)


def add_tie(ties: Sequence[Tie], depth: float, tie: str) -> tuple[Tie, ...]:
    """Tie the curve where it stands now. The curve does not move."""
    if not isfinite(depth):
        raise PickingError("The depth is not a number.")
    if any(item.depth == depth for item in ties):
        raise PickingError("There is a tie at this depth.")
    added = Tie(tie, source_depth(ties, depth), depth)
    return tuple(sorted((*ties, added), key=lambda item: item.depth))


def _tie_index(ties: Sequence[Tie], tie: str) -> int:
    for index, item in enumerate(ties):
        if item.id == tie:
            return index
    raise PickingError("There is no such tie.")


def move_tie(ties: Sequence[Tie], tie: str, depth: float) -> tuple[Tie, ...]:
    """Move a tie between its neighbours. They stay, and the curve stretches between them."""
    at = _tie_index(ties, tie)
    above = ties[at - 1].depth if at else float("-inf")
    below = ties[at + 1].depth if at + 1 < len(ties) else float("inf")
    if not isfinite(depth) or not above < depth < below:
        raise PickingError("A tie stays between its neighbours.")
    return (*ties[:at], replace(ties[at], depth=depth), *ties[at + 1 :])


def remove_tie(ties: Sequence[Tie], tie: str) -> tuple[Tie, ...]:
    """Remove a tie. The curve follows the ties that are left."""
    at = _tie_index(ties, tie)
    return (*ties[:at], *ties[at + 1 :])


def stretches(ties: Sequence[Tie]) -> tuple[float, ...]:
    """Change of length between neighbouring ties, percent. Positive where the curve got longer."""
    return tuple(
        ((below.depth - above.depth) / (below.source - above.source) - 1) * 100
        for above, below in pairwise(ties)
    )


def core_runs(depths: Sequence[float], gap: float) -> tuple[float, ...]:
    """First depths of the recovered intervals: a new one starts after more than `gap` metres."""
    if not isfinite(gap) or gap <= 0:
        raise PickingError("A gap between cores is a positive number.")
    ordered = sorted(depths)
    return tuple(ordered[:1]) + tuple(
        below for above, below in pairwise(ordered) if below - above > gap + EDGE
    )


def core_run(starts: Sequence[float], depth: float) -> int:
    """Number of the interval that holds a sample. Everything above the first start joins it."""
    return max(0, sum(start <= depth + EDGE for start in starts) - 1)


@dataclass(frozen=True)
class Agreement:
    """Pearson correlation of two series and the number of pairs behind it."""

    r: float | None
    count: int


def agreement(
    depths: Sequence[float],
    values: Sequence[float | None],
    places: Sequence[float],
    others: Sequence[float | None],
    reach: float,
) -> Agreement:
    """Compare samples at `places` with the nearest recorded samples of another series.

    Nothing is interpolated. A pair needs both values and depths not farther apart than `reach`
    metres. Of two equally near samples the shallower one is taken. Fewer than three pairs or a
    series without any change have no correlation. This only describes a match and never makes one.
    """
    recorded = sorted(zip(depths, values, strict=True), key=lambda item: item[0])
    pairs = []
    for place, other in zip(places, others, strict=True):
        if other is None or not recorded:
            continue
        depth, value = min(recorded, key=lambda item: (abs(item[0] - place), item[0]))
        if value is not None and abs(depth - place) <= reach + EDGE:
            pairs.append((value, other))
    count = len(pairs)
    if count < 3:
        return Agreement(None, count)
    means = [fsum(pair[side] for pair in pairs) / count for side in (0, 1)]
    away = [(one - means[0], two - means[1]) for one, two in pairs]
    squares = [fsum(pair[side] ** 2 for pair in away) for side in (0, 1)]
    if any(
        square <= (1e-12 * mean) ** 2 * count for square, mean in zip(squares, means, strict=True)
    ):
        return Agreement(None, count)
    r = fsum(one * two for one, two in away) / (squares[0] * squares[1]) ** 0.5
    return Agreement(max(-1.0, min(1.0, r)), count)


@dataclass(frozen=True)
class Top:
    """Top of a stratigraphic unit in one well. The unit belongs to the list of the project."""

    unit: str
    depth: float
    sure: bool = True


@dataclass(frozen=True)
class Horizon:
    """A marked unit from its top down. Without a base its thickness is not known."""

    unit: str
    top: float
    base: float | None


def check_tops(tops: Sequence[Top], base: float | None = None) -> None:
    """Refuse repeated units, repeated depths and a base that is not below every top.

    Any order of ages is allowed, because faults and overturned folds turn it over.
    """
    if not all(isfinite(item.depth) for item in tops) or base is not None and not isfinite(base):
        raise PickingError("The depth is not a number.")
    if len({item.unit for item in tops}) != len(tops):
        raise PickingError("A unit has one top in a well.")
    if len({item.depth for item in tops}) != len(tops):
        raise PickingError("Two tops stand at one depth.")
    if base is not None and any(item.depth >= base for item in tops):
        raise PickingError("The base lies below every top.")


def horizons(tops: Sequence[Top], base: float | None = None) -> tuple[Horizon, ...]:
    """Marked units in the order of depth. Each one goes on to the next marked top."""
    down = sorted(tops, key=lambda item: item.depth)
    ends = [*(item.depth for item in down[1:]), base]
    return tuple(Horizon(item.unit, item.depth, end) for item, end in zip(down, ends, strict=False))


def horizon_at(tops: Sequence[Top], depth: float, base: float | None = None) -> str | None:
    """Unit at a depth. A top belongs to its own unit. Nothing is known above the first top."""
    for item in horizons(tops, base):
        if item.top <= depth and (item.base is None or depth < item.base):
            return item.unit
    return None


NO_PARENTS: Mapping[str, str] = {}


def _lineage(unit: str, parents: Mapping[str, str]) -> list[str]:
    """Return the unit and everything that holds it, from the inside out."""
    line = [unit]
    while (holder := parents.get(line[-1])) is not None:
        if holder in line:
            raise PickingError("Units hold each other in a circle.")
        line.append(holder)
    return line


def check_parents(units: Sequence[str], parents: Mapping[str, str]) -> None:
    """Refuse a circle, an unknown unit and a nested unit that stands apart from its parent.

    `units` go from young to old. A parent goes first, and everything inside it follows at once.
    """
    if not {*parents, *parents.values()} <= set(units):
        raise PickingError("A parent is a unit of the list.")
    for unit in parents:
        _lineage(unit, parents)
    opened: list[str] = []
    for unit in units:
        holder = parents.get(unit)
        while opened and opened[-1] != holder:
            opened.pop()
        if holder is not None and not opened:
            raise PickingError("A nested unit stands in the list inside its parent.")
        opened.append(unit)


@dataclass(frozen=True)
class NestedHorizon:
    """A unit with everything inside it. `implied` means that only units inside it are marked."""

    unit: str
    top: float
    base: float | None
    implied: bool


def nested_horizons(
    tops: Sequence[Top], base: float | None, parents: Mapping[str, str]
) -> tuple[NestedHorizon, ...]:
    """Marked units and their parents in the order of depth, a parent before what it holds.

    A unit goes on to the first top of a unit outside it. A parent without its own top is shown from
    the first marked unit inside it, and this depth is not its top.
    """
    down = horizons(tops, base)
    lines = [_lineage(item.unit, parents) for item in down]
    marked = {item.unit for item in down}
    found: dict[str, NestedHorizon] = {}
    for index, item in enumerate(down):
        for unit in reversed(lines[index]):
            if unit in found or (unit in marked and unit != item.unit):
                continue
            outside = (
                below.top
                for below, line in zip(down[index + 1 :], lines[index + 1 :], strict=True)
                if unit not in line
            )
            found[unit] = NestedHorizon(unit, item.top, next(outside, base), unit not in marked)
    return tuple(found.values())


def early_tops(tops: Sequence[Top], parents: Mapping[str, str]) -> tuple[tuple[str, str], ...]:
    """Marked units whose top stands above the top of a unit that holds them."""
    depth = {item.unit: item.depth for item in tops}
    return tuple(
        (item.unit, holder)
        for item in horizons(tops)
        for holder in _lineage(item.unit, parents)[1:]
        if holder in depth and item.top < depth[holder]
    )


def reversals(
    units: Sequence[str], tops: Sequence[Top], parents: Mapping[str, str] = NO_PARENTS
) -> tuple[tuple[str, str], ...]:
    """Neighbouring marked units where the older one lies above. `units` go from young to old.

    A unit and its parent have no order of ages. `early_tops` finds what is wrong between them.
    """
    age = {unit: index for index, unit in enumerate(units)}
    return tuple(
        (above.unit, below.unit)
        for above, below in pairwise(horizons(tops))
        if age[above.unit] > age[below.unit] and below.unit not in _lineage(above.unit, parents)
    )
