import json
from pathlib import Path

import pytest

from geolab.petrophysics.shale_volume import (
    RELATIONS,
    gamma_ray_index,
    percentile,
    run,
    shale_volume,
)

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "shale_volume_cases.json").read_text(encoding="utf-8")
)
LINES = {"clean": 30.0, "shale": 120.0}


@pytest.mark.parametrize(
    ("relation", "expected"),
    [
        ("linear", 0.5),
        ("larionov_tertiary", 0.21622),
        ("larionov_older", 0.33),
        ("clavier", 0.30716),
        ("stieber", 0.25),
    ],
)
def test_reading_half_way_between_the_lines(relation, expected):
    assert shale_volume(gamma_ray_index(75, 30, 120), relation) == pytest.approx(expected, abs=1e-5)


@pytest.mark.parametrize("relation", RELATIONS)
def test_relations_start_at_zero_rise_and_stay_below_the_linear_one(relation):
    values = [shale_volume(step / 100, relation) for step in range(101)]
    assert values[0] == 0
    assert values == sorted(values)
    assert values[-1] == pytest.approx(1, abs=0.011)
    assert all(value <= step / 100 + 1e-12 for step, value in enumerate(values))


def test_readings_outside_the_lines_are_counted_and_gaps_stay():
    result = run({"gammaRay": [10, 30, 75, None, 120, 200, float("nan")], **LINES})
    assert result["shaleVolume"] == [0, 0, 0.5, None, 1, 1, None]
    assert (result["belowClean"], result["aboveShale"], result["used"]) == (1, 1, 5)
    assert result["excludedCounts"] == {"missing_gamma_ray": 2}
    assert result["summary"]["median"] == 0.5


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"shale": 30.0}, "above the clean line"),
        ({"shale": 20.0}, "above the clean line"),
        ({"clean": -1.0}, "not negative"),
        ({"clean": None}, "finite"),
        ({"relation": "other"}, "Unknown relation"),
        ({"gammaRay": [None]}, "no gamma ray readings"),
    ],
)
def test_unsuitable_input_is_refused(change, message):
    with pytest.raises(ValueError, match=message):
        run({"gammaRay": [50], **LINES, **change})


def test_an_index_outside_the_range_is_refused():
    with pytest.raises(ValueError, match="from 0 to 1"):
        shale_volume(1.2)


def test_percentiles_are_interpolated():
    assert percentile([0, 10], 0.05) == pytest.approx(0.5)
    assert percentile([4], 0.9) == 4


@pytest.mark.parametrize("case", CASES["cases"], ids=lambda case: case["input"]["relation"])
def test_shared_cases(case):
    result = run(case["input"])
    expected = case["result"]
    assert result["shaleVolume"] == pytest.approx(expected["shaleVolume"], abs=1e-12)
    assert result["summary"] == pytest.approx(expected["summary"], abs=1e-12)
    for key in ("version", "used", "excludedCounts", "belowClean", "aboveShale"):
        assert result[key] == expected[key]
