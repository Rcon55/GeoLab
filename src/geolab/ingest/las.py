"""Inventory of LAS 2.0 curves. Describes what a file holds without interpreting any curve."""

import math
import re
from dataclasses import dataclass
from itertools import pairwise

_LINE = re.compile(r"^\s*([^.]*?)\s*\.(\S*)\s*(.*?)\s*:\s*(.*?)\s*$")
_DEPTH_UNITS = {"M": 1.0, "F": 0.3048, "FT": 0.3048}


class LasError(ValueError):
    """The file is not the LAS 2.0 layout that this reader understands."""


@dataclass(frozen=True)
class _Header:
    wrapped: bool
    null: float
    well: str
    curves: list[tuple[str, str, str]]


def _parse_header(lines: list[str]) -> _Header:
    section, wrap, null, well, curves = "", None, None, "", []
    for line in lines:
        if line.startswith("~"):
            section = line[1:2].upper()
        elif section in ("V", "W", "C") and line.strip() and not line.startswith("#"):
            match = _LINE.match(line)
            if not match:
                raise LasError(f"Unreadable header line: {line.strip()[:60]!r}")
            name, unit, value, description = match.groups()
            if section == "C":
                curves.append((name, unit, description))
            elif name.upper() == "VERS" and not value.startswith("2"):
                raise LasError("Only LAS 2.0 is supported.")
            elif name.upper() == "WRAP":
                wrap = value.upper()
            elif name.upper() == "NULL":
                null = float(value)
            elif name.upper() == "WELL":
                well = value
    if wrap not in ("YES", "NO") or null is None or len(curves) < 2:
        raise LasError("The header has no WRAP, NULL or curve list.")
    return _Header(wrap == "YES", null, well, curves)


def inventory(text: str) -> dict:
    """List every curve with its unit, count and the depth range of its non-null samples."""
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if line.upper().startswith("~A")), None)
    if start is None:
        raise LasError("The file has no data section.")
    header = _parse_header(lines[:start])
    width = len(header.curves)
    unit = header.curves[0][1].upper()
    if unit not in _DEPTH_UNITS:
        raise LasError(f"Unknown depth unit {header.curves[0][1]!r}.")
    factor = _DEPTH_UNITS[unit]

    count, first, last = [0] * width, [0.0] * width, [0.0] * width
    depths, record = [], []
    for number, line in enumerate(lines[start + 1 :], start + 2):
        record += line.split()
        if header.wrapped and len(record) < width:
            continue
        if not record:
            continue
        if len(record) != width:
            raise LasError(f"Line {number}: {len(record)} values for {width} curves.")
        values = [float(item) for item in record]
        record = []
        depth = values[0] * factor
        depths.append(depth)
        for index, value in enumerate(values):
            if value != header.null and math.isfinite(value):
                if not count[index]:
                    first[index] = depth
                count[index] += 1
                last[index] = depth
    if record or not depths:
        raise LasError("The data section is empty or ends inside a record.")
    if any(b <= a for a, b in pairwise(depths)):
        raise LasError("Depth does not increase down the file.")
    steps = [b - a for a, b in pairwise(depths)]
    return {
        "well": header.well,
        "rows": len(depths),
        "depthRangeM": [depths[0], depths[-1]],
        "stepRangeM": [round(min(steps), 5), round(max(steps), 5)] if steps else None,
        "curves": [
            {
                "name": name,
                "unit": curve_unit,
                "description": description,
                "values": count[index],
                "depthRangeM": [first[index], last[index]] if count[index] else None,
                # LAS does not mark which curves are interpreted.
                "origin": "unknown",
            }
            for index, (name, curve_unit, description) in enumerate(header.curves)
            if index
        ],
    }
