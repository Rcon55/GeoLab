import json
import math
from array import array
from dataclasses import replace
from pathlib import Path

import pytest

from geolab.las_export import las_names, write_las
from geolab.well_logs import LogCurve, LogSet, parse_las

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/las_export.json").read_text(encoding="utf-8")
)


def log_set(case):
    return LogSet(
        "2.0", case["well"], case["depthName"], "m", array("d", case["depthsM"]), "down",
        [
            LogCurve(i, name, unit, description,
                     array("d", [math.nan if v is None else v for v in values]))
            for i, (name, unit, description, values) in enumerate(case["curves"], 1)
        ],
        case["depthKind"],
    )  # fmt: skip


@pytest.mark.parametrize("case", FIXTURE["files"], ids=lambda case: case["name"])
def test_writes_shared_files_that_read_back(case):
    logs = log_set(case)
    text = write_las(logs, case["depthUnit"], case["notes"])
    assert text.split("\r\n") == case["lines"]
    again = parse_las(text)
    assert list(again.depths_m) == pytest.approx(case["depthsM"], abs=1e-9)
    assert again.well == logs.well.strip()
    for curve, (_, _, _, values) in zip(again.curves, case["curves"], strict=True):
        assert [None if math.isnan(v) else v for v in curve.values] == values


def test_a_slightly_rounded_grid_keeps_its_step():
    depths = array("d", [round(1000 + i * 0.0762, 3) for i in range(5000)])
    logs = replace(
        log_set(FIXTURE["files"][0]), depths_m=depths, curves=[LogCurve(1, "GR", "", "", depths)]
    )
    assert " STEP.M 0.0762 :" in write_las(logs)


def test_names_stay_unique_when_a_suffix_is_taken():
    assert las_names("DEPTH", ["A", "A_2", "a"]) == ["DEPTH", "A", "A_2", "a_3"]


@pytest.mark.parametrize("values", [[], [1.0], [1.0, math.inf, 2.0]])
def test_refuses_what_las_cannot_hold(values):
    logs = log_set(FIXTURE["files"][0])
    curves = [LogCurve(1, "GR", "", "", array("d", values))] if values else []
    with pytest.raises(ValueError, match="LAS"):
        write_las(replace(logs, curves=curves))
