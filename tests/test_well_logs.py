import base64
import json
import math
from pathlib import Path

import pytest

from geolab import well_logs
from geolab.units.dictionary import log_unit_factor
from geolab.well_logs import (
    LasError,
    describe_logs,
    parse_las,
    read_las,
    suggest_log_quantity,
)

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/well_logs.json").read_text(encoding="utf-8")
)
NAMES = {"depthsM": "depths_m", "depthUnit": "depth_unit"}


def named(cases):
    return [pytest.param(case, id=case["name"]) for case in cases]


@pytest.mark.parametrize("case", named(FIXTURE["files"]))
def test_reads_shared_files(case):
    logs = parse_las(case["text"])
    for key, expected in case["expect"].items():
        if key == "curves":
            actual = [
                [c.name, c.unit, c.description, [None if math.isnan(v) else v for v in c.values]]
                for c in logs.curves
            ]
            assert actual == expected
            assert [c.position for c in logs.curves] == list(range(1, len(expected) + 1))
        elif key == "depthsM":
            assert list(logs.depths_m) == pytest.approx(expected, abs=1e-9)
        else:
            assert getattr(logs, NAMES.get(key, key)) == expected
    assert logs.depth_kind == "unknown"
    assert {(c.origin, c.shape) for c in logs.curves} == {("unknown", (1,))}


@pytest.mark.parametrize("case", named(FIXTURE["problems"]))
def test_stops_instead_of_guessing(case):
    with pytest.raises(LasError) as error:
        parse_las(case["text"])
    assert (error.value.code, error.value.line) == (case["code"], case["line"])


@pytest.mark.parametrize("case", named(FIXTURE["encodings"]))
def test_reads_labels_in_a_known_encoding(case):
    data = base64.b64decode(case["base64"])
    if "code" in case:
        with pytest.raises(LasError) as error:
            read_las(data)
        assert error.value.code == case["code"]
    else:
        assert read_las(data, case.get("encoding")).well == case["well"]


def test_quantity_needs_a_matching_name_and_unit():
    for name, unit, quantity, factor in FIXTURE["suggestions"]:
        assert suggest_log_quantity(name, unit) == quantity
        if quantity:
            assert log_unit_factor(quantity, unit) == factor
    assert log_unit_factor("gamma_ray_gapi", "mV") is None


def test_oversized_file_is_not_read_in_part(monkeypatch):
    text = FIXTURE["files"][0]["text"]
    monkeypatch.setattr(well_logs, "MAX_SAMPLES", 5)
    with pytest.raises(LasError) as error:
        parse_las(text)
    assert error.value.code == "size"
    monkeypatch.setattr(well_logs, "MAX_BYTES", 5)
    with pytest.raises(LasError):
        read_las(text.encode())


def test_description_uses_the_interval_of_present_samples():
    header = FIXTURE["files"][0]["text"].partition("10 50")[0]
    report = describe_logs(parse_las(header + "12 -999.25 3\n11 60 2\n10 -999.25 1\n"))
    gamma, nmr = report["curves"]
    assert (gamma["values"], gamma["depthRangeM"]) == (1, [11, 11])
    assert nmr["depthRangeM"] == report["depthRangeM"] == [10, 12]
    assert report["stepRangeM"] == [1, 1]
