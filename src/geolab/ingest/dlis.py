"""Prepare a borehole image from a DLIS file on the user's computer. Nothing leaves it.

    python -m geolab.ingest.dlis list FILE
    python -m geolab.ingest.dlis image FILE --channel BHTA.H --bearing NCNTD.H \\
        --missing -32767 --output FILE.geolab-image

Needs `pip install geolab-core[dlis]`. The library dlisio is licensed under LGPL-3.0.
"""

import argparse
import hashlib
import json
import sys
from pathlib import Path

DEPTH_UNITS = {"m": 1.0, "ft": 0.3048, "0.1 in": 0.00254}
_NEEDED = "Reading DLIS needs extra packages: pip install 'geolab-core[dlis]'"


class DlisError(ValueError):
    """The file or the chosen channels do not allow an image to be prepared."""


def _load(path: Path):
    try:
        from dlisio import dlis
    except ImportError as error:
        raise DlisError(_NEEDED) from error
    return dlis.load(str(path))


def _text(value) -> str:
    return " ".join(str(value or "").split())


def list_channels(path: Path) -> list[dict]:
    """Describe the frames and their channels. Sizes tell which channels are images."""
    with _load(path) as files:
        return [
            {
                "file": number, "frame": frame.name, "index": _text(frame.index),
                "well": _text(file.origins[0].well_name) if file.origins else "",
                "channels": [
                    {"name": channel.name, "values": _size(channel), "unit": _text(channel.units),
                     "description": _text(channel.long_name)}
                    for channel in frame.channels
                ],
            }
            for number, file in enumerate(files, 1)
            for frame in file.frames
        ]  # fmt: skip


def _size(channel) -> int:
    size = 1
    for part in channel.dimension:
        size *= part
    return size


def _find(files, name: str, frame_name: str | None):
    found = [
        (file, frame, channel)
        for file in files
        for frame in file.frames
        for channel in frame.channels
        if channel.name == name and frame_name in (None, frame.name)
    ]
    if not found:
        raise DlisError(f"No channel {name}. Run the command `list` to see the channels.")
    if len(found) > 1:
        frames = ", ".join(frame.name for _, frame, _ in found)
        raise DlisError(f"Channel {name} is in several frames, choose one with --frame: {frames}")
    return found[0]


def _sha256(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def prepare_image(
    path: Path,
    output: Path,
    channel_name: str,
    *,
    frame_name: str | None = None,
    bearing_name: str | None = None,
    missing: float | None = None,
) -> dict:
    """Write one image channel to a new file and report what was found on the way."""
    try:
        import numpy as np

        from geolab.borehole_image import write_image
    except ImportError as error:
        raise DlisError(_NEEDED) from error
    with _load(path) as files:
        file, frame, channel = _find(files, channel_name, frame_name)
        names = [item.name for item in frame.channels]
        if bearing_name is not None and bearing_name not in names:
            raise DlisError(f"Channel {bearing_name} is not in the frame {frame.name}.")
        if _size(channel) < 2:
            raise DlisError(f"Channel {channel_name} holds one value per depth, not an image.")
        index = frame.channels[0]
        # The first channel is depth only when the frame says that it has an index.
        factor = DEPTH_UNITS.get(_text(index.units).lower()) if frame.index_type else None
        if factor is None:
            unit = _text(index.units)
            raise DlisError(f"The index {index.name} [{unit}] is not depth in known units.")
        curves = frame.curves()
        depths = curves[index.name].astype(np.float64) * factor
        values = np.ascontiguousarray(curves[channel_name]).reshape(len(curves), -1)
        bearing = bearing_unit = None
        if bearing_name is not None:
            item = frame.channels[names.index(bearing_name)]
            bearing_unit = _text(item.units)
            if bearing_unit.lower() not in ("deg", "dega", "degree", "degrees", "°"):
                raise DlisError(f"Channel {bearing_name} [{bearing_unit}] is not in degrees.")
            bearing = curves[bearing_name].astype(np.float64)
            # Codes of a missing bearing differ between files, but none of them is an angle.
            bearing[~(np.abs(bearing) <= 360)] = np.nan
        del curves
        stated = [frame.index_min, frame.index_max]
        header = None if None in stated else [float(value) * factor for value in stated]
        manifest = write_image(
            output, values, depths, unit=_text(channel.units), missing=missing, bearing_deg=bearing,
            well=_text(file.origins[0].well_name) if file.origins else "",
            source={
                "name": path.name, "sha256": _sha256(path), "frame": frame.name,
                "channel": channel_name, "description": _text(channel.long_name),
                "depthChannel": index.name, "depthUnit": _text(index.units),
                "headerDepthsM": header,
            },
            bearing=bearing_name and {
                "channel": bearing_name, "unit": bearing_unit,
                "description": _text(frame.channels[names.index(bearing_name)].long_name),
            },
        )  # fmt: skip
        edge = values.min()
        report = {
            "output": str(output), "bytes": output.stat().st_size, "well": manifest["well"],
            "rows": len(depths), "points": manifest["points"],
            "depthsM": [float(depths.min()), float(depths.max())], "headerDepthsM": header,
            "statistics": manifest["statistics"], "bearing": manifest["bearing"], "notes": [],
        }  # fmt: skip
    if header and any(
        abs(a - b) > 0.5 for a, b in zip(sorted(header), report["depthsM"], strict=True)
    ):
        report["notes"].append("The header states other depths than the rows. The rows are used.")
    if missing is None:
        count = int((values == edge).sum())
        report["notes"].append(
            f"No missing value was given. The lowest value {edge} occurs {count} times."
        )
    return report


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Prepare a borehole image from DLIS offline.")
    commands = parser.add_subparsers(dest="command", required=True)
    listing = commands.add_parser("list", help="show frames and channels")
    listing.add_argument("file", type=Path)
    image = commands.add_parser("image", help="write one channel to a .geolab-image file")
    image.add_argument("file", type=Path)
    image.add_argument("--channel", required=True)
    image.add_argument("--frame", help="needed when several frames hold the channel")
    image.add_argument("--bearing", help="channel with the direction of the tool, degrees")
    image.add_argument("--missing", type=float, help="number that marks a missing value")
    image.add_argument("--output", type=Path, required=True, help="new file; keep it outside Git")
    options = parser.parse_args(arguments)
    try:
        if options.command == "list":
            result = list_channels(options.file)
        else:
            result = prepare_image(
                options.file, options.output, options.channel, frame_name=options.frame,
                bearing_name=options.bearing, missing=options.missing,
            )  # fmt: skip
    except (OSError, ValueError, RuntimeError) as error:
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
