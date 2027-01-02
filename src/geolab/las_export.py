"""Write depth curves of one well as an unwrapped LAS 2.0 file.

`las_export.ts` implements the same contract; both run on `tests/fixtures/las_export.json`.
The writer never resamples. Names that LAS cannot hold are changed and can be listed beforehand.
"""

import math
import re
from collections.abc import Iterable, Sequence
from decimal import Decimal
from typing import Literal

from geolab.well_logs import LogSet

_FOOT = 0.3048
_DEPTH_NAMES = ("DEPT", "DEPTH")
_DEPTH_KINDS = {
    "unknown": "Depth, kind not stated",
    "measured": "Measured depth",
    "vertical": "True vertical depth",
}
# The first one that no sample equals marks a missing sample.
_NULLS = (-999.25, -9999.0, -99999.0, -999999.0, -9999999.0)


def _round(value: float, digits: int) -> float:
    return float(f"{value:.{digits}g}")


def _number(value: float) -> str:
    """Shortest text that reads back as the same number, written as JavaScript writes it."""
    if value == 0:
        return "0"
    text = repr(float(value))
    if 1e-6 <= abs(value) < 1e21:
        return format(Decimal(text), "f").removesuffix(".0")
    return re.sub(r"(?:\.0)?e([+-])0*", r"e\1", text)


def _line(text: str) -> str:
    return re.sub(r"[\x00-\x1f\x7f]+", " ", text).strip(" ")


def _unit(text: str) -> str:
    return re.sub(r"[\s:]+", "", text)


def las_names(depth_name: str, names: Sequence[str]) -> list[str]:
    """Names of the depth column and of the curves as the file will hold them.

    LAS allows no spaces, dots or colons in a name, and many programs keep only one of equal names.
    """
    result: list[str] = []
    used: set[str] = set()
    depth = depth_name if depth_name.upper() in _DEPTH_NAMES else "DEPT"
    for name in (depth, *names):
        clean = re.sub(r"[\s.:\x00-\x1f\x7f]+", "_", name.strip())
        clean = re.sub(r"^[~#]", "_", clean) or "CURVE"
        unique, number = clean, 2
        while unique.upper() in used:
            unique, number = f"{clean}_{number}", number + 1
        used.add(unique.upper())
        result.append(unique)
    return result


def _step(depths: Sequence[float]) -> float:
    """Shortest step that gives every depth to the precision it is written with, or 0."""
    if len(depths) < 2:
        return 0.0
    mean = (depths[-1] - depths[0]) / (len(depths) - 1)
    decimals = max(len(_number(depth).partition(".")[2]) for depth in depths)
    # Depths rounded more coarsely than a hundredth of the step are not an even grid.
    allowed = min(abs(mean) / 100, max(0.5 * 10**-decimals, abs(mean) * 1e-6)) * (1 + 1e-6)
    for digits in range(1, 13):
        step = _round(mean, digits)
        if all(abs(d - depths[0] - i * step) <= allowed for i, d in enumerate(depths)):
            return step
    return 0.0


def write_las(
    logs: LogSet, depth_unit: Literal["m", "ft"] = "m", notes: Iterable[str] = ()
) -> str:
    """Return the text of the file. `notes` go to the section for free text."""
    if not len(logs.depths_m) or not logs.curves:
        raise ValueError("A LAS file needs a depth and at least one curve.")
    if any(len(curve.values) != len(logs.depths_m) for curve in logs.curves):
        raise ValueError("A LAS curve needs one value at every depth.")
    columns = [curve.values for curve in logs.curves]
    if any(math.isinf(value) for column in columns for value in column):
        raise ValueError("A LAS file cannot hold an infinite value.")
    # Twelve digits hide the noise of the conversion from feet and are finer than a micrometre.
    factor = 1 if depth_unit == "m" else _FOOT
    depths = [_round(depth / factor, 12) for depth in logs.depths_m]
    null = next(
        (n for n in _NULLS if n not in depths and not any(n in column for column in columns)), None
    )
    if null is None:
        raise ValueError("Every usual NULL value occurs among the samples.")
    unit = "M" if depth_unit == "m" else "FT"
    names = las_names(logs.depth_name, [curve.name for curve in logs.curves])
    lines = [
        "~Version information",
        " VERS. 2.0 : CWLS log ASCII standard, version 2.0",
        " WRAP. NO : One line per depth step",
        "~Well information",
        f" STRT.{unit} {_number(depths[0])} : First depth",
        f" STOP.{unit} {_number(depths[-1])} : Last depth",
        f" STEP.{unit} {_number(_step(depths))} : Step, 0 when it varies",
        f" NULL. {_number(null)} : Missing value",
        " COMP. : Company",
        f" WELL. {_line(logs.well)} : Well",
        " FLD. : Field",
        " LOC. : Location",
        " PROV. : Province",
        " SRVC. : Service company",
        " DATE. : Log date",
        " UWI. : Unique well identifier",
        "~Curve information",
        f" {names[0]}.{unit} : {_DEPTH_KINDS[logs.depth_kind]}",
        *(
            f" {name}.{_unit(curve.unit)} : {_line(curve.description)}".rstrip(" ")
            for name, curve in zip(names[1:], logs.curves, strict=True)
        ),
    ]
    told = [_line(note) for note in notes]
    if told:
        lines += ["~Other information", *(" " + note.lstrip("~# ") for note in told)]
    lines.append("~A " + " ".join(names))
    lines += (
        " ".join([_number(depth), *(_number(null if math.isnan(v) else v) for v in row)])
        for depth, *row in zip(depths, *columns, strict=True)
    )
    return "\r\n".join(lines) + "\r\n"
