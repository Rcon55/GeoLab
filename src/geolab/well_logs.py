"""Well logs: one file of depth curves for one well, read from LAS 1.2 or 2.0.

`well_logs.ts` implements the same contract; both run on `tests/fixtures/well_logs.json`.
Names, units and descriptions stay as written. The reader never sorts, resamples or guesses.
"""

import json
import math
import re
from array import array
from dataclasses import dataclass, field
from importlib.resources import files
from itertools import pairwise
from typing import Literal

from geolab.table_import import decode_text

_V1 = json.loads(files("geolab").joinpath("well-logs-v1.json").read_text(encoding="utf-8"))
MAX_BYTES: int = _V1["limits"]["bytes"]
MAX_SAMPLES: int = _V1["limits"]["samples"]

ProblemCode = Literal[
    "size", "encoding", "version", "wrap", "null", "curves", "data", "section", "header",
    "depth-unit", "number", "width", "incomplete", "empty", "depth-missing", "depth-repeats",
    "depth-turns",
]  # fmt: skip
_MESSAGES: dict[str, str] = {
    "size": "The file is larger than the supported limit.",
    "encoding": "The file cannot be read in this encoding.",
    "version": "Only LAS 1.2 and 2.0 are supported.",
    "wrap": "The header does not say whether lines are wrapped.",
    "null": "The header has no valid NULL value.",
    "curves": "The header needs a depth column and at least one curve.",
    "data": "The file has no data section.",
    "section": "Another section follows the data.",
    "header": "The header line cannot be read.",
    "depth-unit": "The depth unit is not metres or feet.",
    "number": "A data value is not a number.",
    "width": "The number of values differs from the number of curves.",
    "incomplete": "The data end inside a record.",
    "empty": "The data section is empty.",
    "depth-missing": "A depth is missing.",
    "depth-repeats": "A depth is repeated.",
    "depth-turns": "Depth changes direction inside the file.",
}


class LasError(ValueError):
    """The file cannot be read without guessing. `line` counts file lines from one."""

    def __init__(self, code: ProblemCode, line: int | None = None):
        super().__init__(_MESSAGES[code] if line is None else f"Line {line}: {_MESSAGES[code]}")
        self.code = code
        self.line = line


@dataclass(frozen=True)
class LogCurve:
    """Samples follow `LogSet.depths_m`. A missing sample is NaN; the reader accepts no other NaN."""

    position: int
    name: str
    unit: str
    description: str
    values: array
    # Values per depth. Spectra and borehole images will use more than one.
    shape: tuple[int, ...] = (1,)
    # LAS does not mark which curves are interpreted.
    origin: Literal["unknown", "measured", "derived"] = "unknown"


@dataclass(frozen=True)
class LogSet:
    version: str
    well: str
    depth_name: str
    depth_unit: str
    depths_m: array
    direction: Literal["down", "up"]
    curves: list[LogCurve] = field(default_factory=list)
    # LAS rarely states whether depth is measured or vertical.
    depth_kind: Literal["unknown", "measured", "vertical"] = "unknown"


_NUMBER = re.compile(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?")
_LINE_END = re.compile(r"\r\n|\r|\n")
_BLANKS = re.compile(r"[ \t]+")


def _number(text: str) -> float | None:
    value = float(text) if _NUMBER.fullmatch(text) else math.nan
    return value if math.isfinite(value) else None


def _entry(line: str, section: str) -> tuple[str, str, str, str] | None:
    """Split `NAME.UNIT  value : description`. API codes hold no colon, other values may."""
    name, dot, rest = line.partition(".")
    if not dot or not name.strip(" \t"):
        return None
    unit = re.match(r"[^ \t:]*", rest)[0]
    rest = rest[len(unit) :]
    value, colon, description = rest.partition(":") if section == "C" else rest.rpartition(":")
    if not colon:
        value, description = rest, ""
    return tuple(part.strip(" \t") for part in (name, unit, value, description))


def parse_las(text: str) -> LogSet:
    lines = _LINE_END.split(text.removesuffix("\x1a"))
    section, version, wrapped, null, well = "", "", None, None, ""
    names: list[tuple[str, str, str]] = []
    start = None
    for number, line in enumerate(lines, 1):
        stripped = line.strip(" \t")
        if stripped.startswith("~"):
            section = stripped[1:2].upper()
            if section == "A":
                start = number
                break
            continue
        if section not in ("V", "W", "C") or not stripped or stripped.startswith("#"):
            continue
        entry = _entry(line, section)
        if entry is None:
            raise LasError("header", number)
        name, unit, value, description = entry
        key = name.upper()
        if section == "C":
            names.append((name, unit, description))
        elif section == "V" and key == "VERS":
            parsed = _number(value)
            version = {1.2: "1.2", 2.0: "2.0"}.get(parsed, "")
            if not version:
                raise LasError("version", number)
        elif section == "V" and key == "WRAP":
            wrapped = {"YES": True, "NO": False}.get(value.upper())
        elif section == "W" and key == "NULL":
            null = _number(value)
        elif section == "W" and key == "WELL":
            # LAS 1.2 writes the label first and the text after the colon.
            well = description if version == "1.2" else value
    if not version:
        raise LasError("version")
    if start is None:
        raise LasError("data")
    if wrapped is None:
        raise LasError("wrap")
    if null is None:
        raise LasError("null")
    if len(names) < 2:
        raise LasError("curves")
    depth_name, depth_unit, _ = names[0]
    factor = _V1["depthUnits"].get(depth_unit.lower())
    if factor is None:
        raise LasError("depth-unit")

    width = len(names)
    columns = [array("d") for _ in names]
    record: list[float] = []
    previous, sign, samples = None, 0, 0
    for number, line in enumerate(lines[start:], start + 1):
        stripped = line.strip(" \t")
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("~"):
            raise LasError("section", number)
        for item in _BLANKS.split(stripped):
            value = _number(item)
            if value is None:
                raise LasError("number", number)
            record.append(value)
        if len(record) > width or (not wrapped and len(record) < width):
            raise LasError("width", number)
        if len(record) < width:
            continue
        samples += width
        if samples > MAX_SAMPLES:
            raise LasError("size")
        depth = record[0]
        if depth == null:
            raise LasError("depth-missing", number)
        if previous is not None:
            step = (depth > previous) - (depth < previous)
            if not step:
                raise LasError("depth-repeats", number)
            if sign and step != sign:
                raise LasError("depth-turns", number)
            sign = step
        previous = depth
        columns[0].append(depth * factor)
        for column, value in zip(columns[1:], record[1:], strict=True):
            column.append(math.nan if value == null else value)
        record = []
    if record:
        raise LasError("incomplete")
    if previous is None:
        raise LasError("empty")
    return LogSet(
        version, well, depth_name, depth_unit, columns[0], "up" if sign < 0 else "down",
        [LogCurve(i, *names[i], columns[i]) for i in range(1, width)],
    )  # fmt: skip


def read_las(data: bytes, encoding: str | None = None) -> LogSet:
    """Read file bytes. Pass an encoding when the labels cannot be recognized."""
    if len(data) > MAX_BYTES:
        raise LasError("size")
    try:
        found, text, _ = decode_text(data.removesuffix(b"\x1a"), encoding)
    except ValueError as error:
        raise LasError("encoding") from error
    if found is None:
        raise LasError("encoding")
    return parse_las(text)


def _unit(unit: str) -> str:
    return unit.lower().replace("µ", "u").replace("μ", "u")


def log_unit_factor(quantity: str, unit: str) -> float | None:
    """Factor to the canonical unit named by the quantity, or None for an unknown unit."""
    return _V1["quantities"][quantity]["units"].get(_unit(unit))


def suggest_log_quantity(name: str, unit: str) -> str | None:
    """Suggest a quantity only when both the exact name and the unit agree. A person confirms."""
    for quantity, entry in _V1["quantities"].items():
        if name.lower() in entry["names"] and _unit(unit) in entry["units"]:
            return quantity
    return None


def describe_logs(logs: LogSet) -> dict:
    """List the curves with counts and the depth range of their samples, without the samples."""
    depths = logs.depths_m
    steps = [abs(b - a) for a, b in pairwise(depths)]
    curves = []
    for curve in logs.curves:
        present = [i for i, value in enumerate(curve.values) if not math.isnan(value)]
        ends = [depths[present[0]], depths[present[-1]]] if present else None
        curves.append({
            "name": curve.name, "unit": curve.unit, "description": curve.description,
            "values": len(present), "depthRangeM": sorted(ends) if ends else None,
            "origin": curve.origin,
        })  # fmt: skip
    return {
        "well": logs.well,
        "rows": len(depths),
        "depthRangeM": sorted([depths[0], depths[-1]]),
        "stepRangeM": [round(min(steps), 5), round(max(steps), 5)] if steps else None,
        "curves": curves,
    }
