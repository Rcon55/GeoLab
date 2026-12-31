"""Shale volume from a gamma ray curve.

The gamma ray index places a reading between a declared clean line and a declared shale line, and
one of five published relations turns it into shale volume. Research model: equations and limits
are described in docs/science/shale-volume.md. Only the standard library is used, so the same file
runs in native Python and in the browser.
"""

from collections.abc import Callable, Mapping
from math import isfinite, sqrt
from typing import Any

FORMULA_VERSION = "shale-volume-1"

RELATIONS: dict[str, Callable[[float], float]] = {
    "linear": lambda index: index,
    "larionov_tertiary": lambda index: 0.083 * (2 ** (3.7 * index) - 1),
    "larionov_older": lambda index: 0.33 * (2 ** (2 * index) - 1),
    "clavier": lambda index: 1.7 - sqrt(3.38 - (index + 0.7) ** 2),
    "stieber": lambda index: index / (3 - 2 * index),
}


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not isfinite(value):
        return None
    return float(value)


def gamma_ray_index(gamma_ray: float, clean: float, shale: float) -> float:
    """Return the place of a reading between the lines: 0 at the clean one, 1 at the shale one.

    A reading outside the lines gives a value below 0 or above 1.
    """
    first, last = _number(clean), _number(shale)
    if first is None or last is None or first < 0:
        raise ValueError("Gamma ray lines must be finite and not negative.")
    if last <= first:
        raise ValueError("The shale line must be above the clean line.")
    return (gamma_ray - first) / (last - first)


def shale_volume(index: float, relation: str = "linear") -> float:
    """Return shale volume as a fraction for an index from 0 to 1."""
    if relation not in RELATIONS:
        raise ValueError("Unknown relation of shale volume.")
    if not 0 <= index <= 1:
        raise ValueError("Gamma ray index must be from 0 to 1.")
    # Rounding must not turn the clean line into a tiny negative volume.
    return max(0.0, RELATIONS[relation](index))


def percentile(values: list[float], share: float) -> float:
    """Return a percentile of sorted values with linear interpolation between neighbors."""
    place = share * (len(values) - 1)
    low = int(place)
    high = min(low + 1, len(values) - 1)
    return values[low] + (values[high] - values[low]) * (place - low)


def run(data: Mapping[str, Any], report: Callable[[int, int], Any] | None = None) -> dict[str, Any]:
    """Calculate shale volume for every reading of ``gammaRay`` in the order of the input.

    Readings outside the lines take the index of the nearer line and are counted. A missing
    reading gives a missing volume.
    """
    clean, shale = data.get("clean"), data.get("shale")
    relation = data.get("relation", "linear")
    gamma_ray_index(0.0, clean, shale)
    shale_volume(0.0, relation)
    volumes: list[float | None] = []
    below = above = 0
    for reading in map(_number, data["gammaRay"]):
        if reading is None:
            volumes.append(None)
            continue
        index = gamma_ray_index(reading, clean, shale)
        below += index < 0
        above += index > 1
        volumes.append(shale_volume(min(1.0, max(0.0, index)), relation))
    known = sorted(volume for volume in volumes if volume is not None)
    if not known:
        raise ValueError("There are no gamma ray readings in the interval.")
    return {
        "version": FORMULA_VERSION,
        "relation": relation,
        "shaleVolume": volumes,
        "used": len(known),
        "excludedCounts": (
            {"missing_gamma_ray": len(volumes) - len(known)} if len(known) < len(volumes) else {}
        ),
        "belowClean": below,
        "aboveShale": above,
        "summary": {
            "p10": percentile(known, 0.1),
            "median": percentile(known, 0.5),
            "p90": percentile(known, 0.9),
        },
    }
