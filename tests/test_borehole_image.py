"""All images are synthetic. No recorded value is copied."""

import hashlib
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from zipfile import ZipFile

import numpy as np
import pytest

from geolab.borehole_image import BoreholeImage, ImageError, shifts, write_image
from geolab.ingest import dlis

FIXTURES = Path(__file__).parent / "fixtures"
MISSING = -999


def turning(rows=5000, points=36, dtype="int16"):
    """A vertical stripe at 90 degrees, recorded by a tool that turns once in 720 rows."""
    bearing = np.arange(rows) * 0.5 % 360
    values = np.full((rows, points), 100, dtype)
    values[np.arange(rows), (9 - shifts(bearing, points, 1)) % points] = 500
    return values, 1000 + np.arange(rows) * 0.005, bearing


def test_recorded_values_survive_bit_for_bit(tmp_path):
    values, depths, bearing = turning()
    values[7], values[9, 3], values[10, 4] = MISSING, MISSING, 0
    path = tmp_path / "a.geolab-image"
    manifest = write_image(
        path, values, depths, unit="mV", missing=MISSING, bearing_deg=bearing, well="Synthetic"
    )
    assert manifest["statistics"]["missingValues"] == 37
    assert manifest["statistics"]["emptyRows"] == 1
    with BoreholeImage(path) as image:
        assert image.manifest == manifest
        assert image.rows(0, 0, 5000).tobytes() == values.tobytes()
        assert (image.rows(0, 1000, 1100) == values[1000:1100]).all()
        assert (image.depths_m() == depths).all()
        assert (image.bearing_deg() == bearing).all()
        assert [(entry["step"], entry["rows"]) for entry in manifest["levels"]] == [
            (1, 5000), (4, 1250), (16, 313),
        ]  # fmt: skip
        # Three present rows are averaged where the fourth is empty.
        assert image.rows(1, 1, 2)[0, 0] == round(values[4:7, 0].mean())
        assert image.depths_m(2)[-1] == pytest.approx(depths[4992:].mean())


def test_a_turning_tool_is_straightened_before_averaging(tmp_path):
    values, depths, bearing = turning(20000)
    bearing[5000:5100] = np.nan
    path = tmp_path / "a.geolab-image"
    write_image(path, values, depths, unit="mV", missing=MISSING, bearing_deg=bearing)
    with BoreholeImage(path) as image:
        level = len(image.manifest["levels"]) - 1
        assert image.manifest["levels"][level]["step"] == 64
        rows = image.manifest["levels"][level]["rows"]
        straight = image.rows(level, 0, rows, "plus")
        assert (straight[:78, 9] == 500).all() and (straight[:78, 20] == 100).all()
        assert image.rows(level, 0, 78, "recorded").max() < 500
        assert image.rows(level, 0, 78, "minus").max() < 500
        # Rows without a bearing are left out of the turned image only.
        assert (straight[79] == 500)[9] and (image.rows(level, 79, 80) != MISSING).all()
        assert (image.rows(2, 315, 316, "plus") == MISSING).all()


def test_uneven_steps_and_upward_records_keep_their_depths(tmp_path):
    depths = np.array([12.0, 11.5, 11.4, 10.0])
    values = np.arange(8, dtype="float32").reshape(4, 2)
    values[1, 0] = np.nan
    path = tmp_path / "a.geolab-image"
    assert write_image(path, values, depths, unit="")["recordedUpwards"]
    with BoreholeImage(path) as image:
        assert list(image.depths_m()) == [10.0, 11.4, 11.5, 12.0]
        assert np.array_equal(image.rows(0, 0, 4), values[::-1], equal_nan=True)


def test_an_average_never_turns_into_a_missing_value(tmp_path):
    values = np.array([[-1, 5], [1, 5], [-1, 5], [1, 5]], "int16")
    path = tmp_path / "a.geolab-image"
    write_image(path, values, np.arange(4.0), unit="", missing=0)
    with BoreholeImage(path) as image:
        assert image.manifest["levels"][1]["missing"] is None
        assert image.rows(1, 0, 1).tolist() == [[0, 5]]


@pytest.mark.parametrize(
    "depths, text",
    [
        ([1, 2, 2, 3], "is repeated at row 3"),
        ([1, 2, 1.5, 3], "changes direction at row 3"),
        ([1, 2, np.nan, 3], "Row 3 has no depth"),
    ],
)
def test_depths_are_not_repaired(tmp_path, depths, text):
    with pytest.raises(ImageError, match=text):
        write_image(tmp_path / "a", np.ones((4, 2), "int16"), depths, unit="")
    assert not list(tmp_path.iterdir())


def test_an_interrupted_file_does_not_stay(tmp_path, monkeypatch):
    values, depths, _ = turning()
    calls = []

    def fail(self, info, data):
        calls.append(info)
        if len(calls) == 3:
            raise OSError("disk full")

    monkeypatch.setattr(ZipFile, "writestr", fail)
    with pytest.raises(OSError, match="disk full"):
        write_image(tmp_path / "a", values, depths, unit="")
    assert not list(tmp_path.iterdir())


def test_a_damaged_part_and_another_version_are_refused(tmp_path):
    values, depths, _ = turning()
    path = tmp_path / "a.geolab-image"
    write_image(path, values, depths, unit="")
    with ZipFile(path) as archive:
        info = archive.getinfo("rows/0/recorded/1")
        manifest = json.loads(archive.read("manifest.json"))
    content = bytearray(path.read_bytes())
    content[info.header_offset + 60] ^= 0xFF
    path.write_bytes(content)
    with BoreholeImage(path) as image:
        assert (image.rows(0, 0, 1024) == values[:1024]).all()
        with pytest.raises(ImageError, match="rows/0/recorded/1 is damaged"):
            image.rows(0, 1000, 1100)
    with ZipFile(tmp_path / "b", "w") as archive:
        archive.writestr("manifest.json", json.dumps({**manifest, "version": 2}))
    with pytest.raises(ImageError, match="version"):
        BoreholeImage(tmp_path / "b")


def test_shared_fixture_reads_as_described():
    expected = json.loads((FIXTURES / "borehole_image.json").read_text(encoding="utf-8"))
    with BoreholeImage(FIXTURES / "borehole_image.geolab-image") as image:
        for case in expected["rows"]:
            rows = image.rows(case["level"], case["start"], case["stop"], case["variant"])
            assert rows.tolist() == case["values"]
        for level, depths in enumerate(expected["firstDepths"]):
            assert image.depths_m(level)[:2].tolist() == pytest.approx(depths)
        assert shifts(np.array(expected["bearings"]), 12, 1).tolist() == expected["plus"]
        assert shifts(np.array(expected["bearings"]), 12, -1).tolist() == expected["minus"]


# DLIS. The library cannot write files, so its objects are replaced.


def channel(name, size=1, units="", text=""):
    return SimpleNamespace(name=name, dimension=[size], units=units, long_name=text)


class Files(list):
    def __enter__(self):
        return self

    def __exit__(self, *_):
        pass


@pytest.fixture
def source(tmp_path, monkeypatch):
    values, depths, bearing = turning(100)
    bearing[4] = -32767
    record = np.zeros(100, [("TDEP", "f8"), ("IMG", "i2", (36,)), ("DIR", "f4"), ("GR", "f4")])
    record["TDEP"], record["IMG"], record["DIR"] = depths / 0.3048, values, bearing
    frame = SimpleNamespace(
        name="F1", index="TDEP", index_type="BOREHOLE-DEPTH", index_min=900 / 0.3048,
        index_max=1000.495 / 0.3048, curves=lambda: record,
        channels=[channel("TDEP", units="ft"), channel("IMG", 36, "mV", "Amplitude  image"),
                  channel("DIR", units="deg"), channel("GR", units="gAPI")],
    )  # fmt: skip
    file = SimpleNamespace(origins=[SimpleNamespace(well_name="Synthetic")], frames=[frame])
    monkeypatch.setattr(dlis, "_load", lambda path: Files([file]))
    path = tmp_path / "source.dlis"
    path.write_bytes(b"synthetic")
    return SimpleNamespace(
        path=path, output=tmp_path / "out", frame=frame, file=file, values=values
    )


def test_prepares_a_channel_and_reports_header_depths(source, capsys):
    arguments = ["image", str(source.path), "--channel", "IMG", "--output", str(source.output)]
    assert dlis.main([*arguments, "--bearing", "DIR"]) == 0
    report = json.loads(capsys.readouterr().out)
    assert report["depthsM"][0] == pytest.approx(1000)
    assert report["headerDepthsM"][0] == pytest.approx(900)
    assert any("header" in note for note in report["notes"])
    assert any("lowest value 100 occurs 3500 times" in note for note in report["notes"])
    with BoreholeImage(source.output) as image:
        assert (image.rows(0, 0, 100) == source.values).all()
        assert image.manifest["bearing"]["rowsWithout"] == 1
        assert image.manifest["source"]["sha256"] == hashlib.sha256(b"synthetic").hexdigest()
        assert image.manifest["source"]["description"] == "Amplitude image"
    assert dlis.main(arguments) == 1
    assert "already exists" in capsys.readouterr().err


def test_lists_channels(source, capsys):
    assert dlis.main(["list", str(source.path)]) == 0
    (frame,) = json.loads(capsys.readouterr().out)
    assert frame["well"] == "Synthetic"
    assert [(item["name"], item["values"]) for item in frame["channels"]][:2] == [
        ("TDEP", 1), ("IMG", 36),
    ]  # fmt: skip


@pytest.mark.parametrize(
    "options, text",
    [
        ({"channel_name": "NONE"}, "No channel NONE"),
        ({"channel_name": "GR"}, "one value per depth"),
        ({"channel_name": "IMG", "bearing_name": "NONE"}, "Channel NONE is not in the frame F1"),
        ({"channel_name": "IMG", "bearing_name": "GR"}, "not in degrees"),
    ],
)
def test_channels_are_never_guessed(source, options, text):
    with pytest.raises(dlis.DlisError, match=text):
        dlis.prepare_image(source.path, source.output, **options)
    assert not source.output.exists()


def test_ambiguous_frames_and_unknown_depth_stop(source):
    source.file.frames.append(source.frame)
    with pytest.raises(dlis.DlisError, match="several frames"):
        dlis.prepare_image(source.path, source.output, "IMG")
    source.file.frames.pop()
    source.frame.channels[0].units = "s"
    with pytest.raises(dlis.DlisError, match="not depth in known units"):
        dlis.prepare_image(source.path, source.output, "IMG")


def test_missing_packages_are_named(tmp_path, monkeypatch, capsys):
    monkeypatch.setitem(sys.modules, "dlisio", None)
    assert dlis.main(["list", str(tmp_path)]) == 1
    assert "geolab-core[dlis]" in capsys.readouterr().err
