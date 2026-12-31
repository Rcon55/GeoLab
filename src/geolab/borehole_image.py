"""Borehole image file: one wrapped channel, cut into parts that are read separately.

The file is an ordinary ZIP archive. `manifest.json` describes it, `depths/<level>` holds the depth
of every row in metres, `rows/<level>/<variant>/<part>` holds values in little-endian order.
Level 0 keeps the recorded numbers. Every next level averages four times more rows.

An average of rows recorded by a turning tool is blurred, so from level 2 on there are three
variants: `recorded`, and `plus` and `minus`, turned by the bearing before averaging.

Needs numpy, installed with `geolab-core[dlis]`.
"""

import json
import math
import os
from collections.abc import Iterator
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, BadZipFile, ZipFile, ZipInfo

import numpy as np

FORMAT = "geolab-borehole-image"
VERSION = 1
PART_ROWS = 1024
STEP = 4
# Averaging this many rows is taken as harmless while the tool turns.
SHARED_LEVELS = 2
TYPES = ("int8", "uint8", "int16", "uint16", "int32", "float32", "float64")
_BLOCK = STEP**SHARED_LEVELS * 256
_VARIANTS = ("recorded", "plus", "minus")


class ImageError(ValueError):
    """The image cannot be written or read without guessing."""


def shifts(bearing_deg: np.ndarray, points: int, sign: int) -> np.ndarray:
    """Whole points to turn each row by. Nothing is interpolated between points."""
    turns = np.nan_to_num(sign * bearing_deg * points / 360)
    # Halves go up in both implementations.
    return np.floor(turns + 0.5).astype(np.int64) % points


def turn(rows: np.ndarray, moved: np.ndarray) -> np.ndarray:
    points = rows.shape[1]
    return np.take_along_axis(rows, (np.arange(points) - moved[:, None]) % points, axis=1)


def _present(values: np.ndarray, missing: float | None) -> np.ndarray:
    present = np.isfinite(values) if values.dtype.kind == "f" else np.ones(values.shape, bool)
    return present if missing is None else present & (values != missing)


def _group(values: np.ndarray, step: int) -> np.ndarray:
    return np.add.reduceat(values, np.arange(0, len(values), step), axis=0)


def _check(values, depths_m, missing, bearing_deg) -> None:
    if values.ndim != 2 or min(values.shape) < 2 or len(values) != len(depths_m):
        raise ImageError(
            "An image needs at least two rows of at least two points and their depths."
        )
    if values.dtype.name not in TYPES:
        raise ImageError(f"Values of type {values.dtype} are not supported.")
    if values.dtype.kind != "f" and missing is not None and values.dtype.type(missing) != missing:
        raise ImageError(f"The missing value {missing} does not fit the type {values.dtype}.")
    if not np.isfinite(depths_m).all():
        raise ImageError(f"Row {int(np.argmin(np.isfinite(depths_m))) + 1} has no depth.")
    steps = np.diff(depths_m)
    for wrong, text in ((steps == 0, "is repeated"), (steps * steps[0] < 0, "changes direction")):
        if wrong.any():
            row = int(np.argmax(wrong)) + 2
            raise ImageError(f"Depth {text} at row {row}, {depths_m[row - 1]:.4f} m.")
    if bearing_deg is not None and len(bearing_deg) != len(values):
        raise ImageError("Every row needs its own bearing.")


def _levels(values, depths_m, missing, bearing_deg) -> Iterator[tuple[int, dict, np.ndarray]]:
    """Yield the number of averaged rows, sums with counts by variant, and depths."""
    points = values.shape[1]
    variants = _VARIANTS if bearing_deg is not None else _VARIANTS[:1]
    known = np.isfinite(bearing_deg) if bearing_deg is not None else None
    sums = {(step, name): [] for step in (STEP, STEP**2) for name in variants}
    for start in range(0, len(values), _BLOCK):
        block = values[start : start + _BLOCK]
        present = _present(block, missing)
        filled = np.where(present, block, 0).astype(np.float64)
        sums[STEP, "recorded"].append((_group(filled, STEP), _group(present.astype("i4"), STEP)))
        for sign, name in zip((0, 1, -1), variants, strict=False):
            rows, there = filled, present
            if sign:
                own = slice(start, start + _BLOCK)
                moved = shifts(bearing_deg[own], points, sign)
                # A row without a bearing has no place on a turned image.
                there = turn(present, moved) & known[own, None]
                rows = np.where(there, turn(filled, moved), 0)
            sums[STEP**2, name].append((_group(rows, STEP**2), _group(there.astype("i4"), STEP**2)))

    def joined(step, name):
        return tuple(np.concatenate(part) for part in zip(*sums[step, name], strict=True))

    def depths(step):
        starts = np.arange(0, len(depths_m), step)
        return np.add.reduceat(depths_m, starts) / np.diff([*starts, len(depths_m)])

    yield STEP, {"recorded": joined(STEP, "recorded")}, depths(STEP)
    step, level = STEP**2, {name: joined(STEP**2, name) for name in variants}
    while True:
        yield step, level, depths(step)
        if len(level["recorded"][0]) <= PART_ROWS:
            return
        step *= STEP
        level = {name: tuple(_group(part, STEP) for part in pair) for name, pair in level.items()}


def write_image(
    path: Path,
    values: np.ndarray,
    depths_m: np.ndarray,
    *,
    unit: str,
    missing: float | None = None,
    bearing_deg: np.ndarray | None = None,
    well: str = "",
    source: dict | None = None,
    bearing: dict | None = None,
) -> dict:
    """Write the file and return its manifest. An interrupted file does not stay on disk."""
    depths_m = np.asarray(depths_m, dtype=np.float64)
    if bearing_deg is not None:
        bearing_deg = np.asarray(bearing_deg, dtype=np.float64)
    _check(values, depths_m, missing, bearing_deg)
    upwards = bool(depths_m[0] > depths_m[-1])
    if upwards:
        values, depths_m = values[::-1], depths_m[::-1]
        bearing_deg = None if bearing_deg is None else bearing_deg[::-1]
    present = _present(values, missing)
    recorded = values[present]
    if not recorded.size:
        raise ImageError("Every value is missing.")
    low, high = np.percentile(recorded, [2, 98])
    # Averages keep the type of the channel unless one of them could equal the missing value.
    own = values.dtype.kind != "f" and missing is not None
    own = own and not recorded.min() <= missing <= recorded.max()
    kept = values.dtype if own else np.dtype("float32")
    manifest = {
        "format": FORMAT, "version": VERSION, "well": well, "unit": unit,
        "source": source or {}, "points": values.shape[1], "partRows": PART_ROWS,
        "missing": missing, "recordedUpwards": upwards,
        "bearing": None if bearing_deg is None else {
            **(bearing or {}), "rowsWithout": int((~np.isfinite(bearing_deg)).sum()),
        },
        "statistics": {
            "min": float(recorded.min()), "max": float(recorded.max()),
            "percentile2": float(low), "percentile98": float(high),
            "missingValues": int(present.size - recorded.size),
            "emptyRows": int((~present.any(axis=1)).sum()),
        },
        "levels": [],
    }  # fmt: skip
    del present, recorded
    path = Path(path)
    if path.exists():
        raise ImageError(f"{path} already exists.")
    part = path.with_name(path.name + ".part")
    try:
        with ZipFile(part, "w", ZIP_DEFLATED, allowZip64=False) as archive:

            def put(name: str, data: bytes) -> None:
                # A fixed time makes equal inputs give equal files.
                info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                info.compress_type = ZIP_STORED if name == "manifest.json" else ZIP_DEFLATED
                archive.writestr(info, data)

            def level(step: int, variants: dict, depths: np.ndarray) -> None:
                number = len(manifest["levels"])
                put(f"depths/{number}", depths.astype("<f8").tobytes())
                for name, rows in variants.items():
                    for index, start in enumerate(range(0, len(rows), PART_ROWS)):
                        piece = rows[start : start + PART_ROWS]
                        put(f"rows/{number}/{name}/{index}",
                            piece.astype(piece.dtype.newbyteorder("<")).tobytes())  # fmt: skip
                manifest["levels"].append({
                    "step": step, "rows": len(depths), "variants": list(variants),
                    "type": next(iter(variants.values())).dtype.name,
                    "missing": missing if step == 1 or own else None,
                })  # fmt: skip

            level(1, {"recorded": values}, depths_m)
            if bearing_deg is not None:
                put("bearing", bearing_deg.astype("<f8").tobytes())
            for step, sums, depths in _levels(values, depths_m, missing, bearing_deg):
                averages = {}
                for name, (total, count) in sums.items():
                    mean = np.divide(
                        total, count, out=np.full(total.shape, np.nan), where=count > 0
                    )
                    if own:
                        mean = np.where(count > 0, np.floor(np.nan_to_num(mean) + 0.5), missing)
                    averages[name] = mean.astype(kept)
                level(step, averages, depths)
            text = json.dumps(manifest, ensure_ascii=False, indent=1, allow_nan=False)
            put("manifest.json", text.encode())
        os.replace(part, path)
    finally:
        part.unlink(missing_ok=True)
    return manifest


class BoreholeImage:
    """Reads parts of a prepared file. Values are returned as stored, with their missing value."""

    def __init__(self, path: Path):
        try:
            self._archive = ZipFile(path)
            self.manifest = json.loads(self._archive.read("manifest.json"))
        except (BadZipFile, KeyError, UnicodeDecodeError, json.JSONDecodeError) as error:
            raise ImageError("This is not a borehole image file.") from error
        if self.manifest.get("format") != FORMAT or self.manifest.get("version") != VERSION:
            self._archive.close()
            raise ImageError("This version of the image file is not supported. Prepare it again.")

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self._archive.close()

    def _read(self, name: str, kind: str) -> np.ndarray:
        try:
            return np.frombuffer(self._archive.read(name), np.dtype(kind).newbyteorder("<"))
        except (BadZipFile, KeyError, ValueError, OSError) as error:
            raise ImageError(f"Part {name} is damaged.") from error
        except Exception as error:  # zlib.error has no common base with the others
            raise ImageError(f"Part {name} is damaged.") from error

    def depths_m(self, level: int = 0) -> np.ndarray:
        return self._read(f"depths/{level}", "float64")

    def bearing_deg(self) -> np.ndarray | None:
        return self._read("bearing", "float64") if self.manifest["bearing"] else None

    def rows(self, level: int, start: int, stop: int, variant: str = "recorded") -> np.ndarray:
        entry, size = self.manifest["levels"][level], self.manifest["partRows"]
        if not 0 <= start < stop <= entry["rows"] or variant not in entry["variants"]:
            raise ImageError("These rows are not in the file.")
        first, last = start // size, math.ceil(stop / size)
        parts = [
            self._read(f"rows/{level}/{variant}/{i}", entry["type"]) for i in range(first, last)
        ]
        rows = np.concatenate(parts).reshape(-1, self.manifest["points"])
        return rows[start - first * size : stop - first * size]
