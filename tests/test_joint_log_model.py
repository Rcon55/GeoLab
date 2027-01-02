import json
import random
from copy import deepcopy
from math import sin, sqrt
from pathlib import Path

import pytest

from geolab.petrophysics.joint_log_model import COMPONENTS, LOGS, nearest_volumes, run

FIXTURE = Path(__file__).parent / "fixtures" / "joint_log_model_cases.json"
FOOT = 1e-6 / 0.3048
PROPERTIES = {
    "rock": {"gammaRay": 20.0, "density": 2650.0, "neutron": 0.0, "slowness": 55.5 * FOOT},
    "shale": {"gammaRay": 140.0, "density": 2500.0, "neutron": 0.35, "slowness": 100 * FOOT},
    "fluid": {"gammaRay": 0.0, "density": 1000.0, "neutron": 1.0, "slowness": 189 * FOOT},
}
UNCERTAINTIES = {"gammaRay": 10.0, "density": 30.0, "neutron": 0.03, "slowness": 4 * FOOT}
WATER = {"a": 1.0, "m": 2.0, "n": 2.0, "waterResistivity": 0.1, "shaleResistivity": 4.0}


def logs_of(volumes, names=LOGS, properties=PROPERTIES):
    """Calculate logs from (shale, porosity) pairs by the same mixing."""
    return {
        name: {
            "values": [
                (1 - shale - pores) * properties["rock"][name]
                + shale * properties["shale"][name]
                + pores * properties["fluid"][name]
                for shale, pores in volumes
            ],
            "uncertainty": UNCERTAINTIES[name],
        }
        for name in names
    }


def given(logs, resistivity=None, limit=False, **change):
    data = {"logs": logs, "properties": deepcopy(PROPERTIES), "largeMisfit": 4.0}
    if resistivity is not None:
        data["resistivity"] = {
            "values": resistivity,
            "parameters": WATER,
            "limit": limit,
            "uncertainty": 0.1,
        }
    return {**data, **change}


def test_hand_calculation():
    # 0.6 of sandstone, 0.2 of shale, 0.2 of pores: 12 + 28 gAPI, 1590 + 500 + 200 kg/m3.
    logs = {
        "gammaRay": {"values": [40.0], "uncertainty": 10},
        "density": {"values": [2290.0], "uncertainty": 30},
        "neutron": {"values": [0.27], "uncertainty": 0.03},
    }
    result = run(given(logs, [10.0]))
    assert result["rock"] == [pytest.approx(0.6)]
    assert result["shaleVolume"] == [pytest.approx(0.2)]
    assert result["porosity"] == [pytest.approx(0.2)]
    # The same root as in tests/test_water_saturation.py.
    assert result["saturation"] == [pytest.approx(0.4414, abs=1e-4)]
    assert result["misfit"] == [pytest.approx(0, abs=1e-20)]
    assert result["boundary"] == result["largeMisfit"] == 0


@pytest.mark.parametrize(
    "names", [LOGS, ("gammaRay", "density"), ("density", "neutron"), ("gammaRay", "slowness")]
)
def test_known_volumes_come_back(names):
    volumes = [(0.0, 0.0), (1.0, 0.0), (0.3, 0.15), (0.05, 0.33), (0.0, 1.0)]
    result = run(given(logs_of(volumes, names)))
    for (shale, pores), found, porosity in zip(
        volumes, result["shaleVolume"], result["porosity"], strict=True
    ):
        assert found == pytest.approx(shale, abs=1e-9)
        assert porosity == pytest.approx(pores, abs=1e-9)


def test_solution_on_the_boundary_is_the_best_one():
    # Cleaner than the clean line: without conditions shale would be negative.
    logs = logs_of([(-0.1, 0.2), (0.2, -0.05), (0.9, 0.2)])
    result = run(given(logs))
    assert result["boundary"] == 3
    assert result["shaleVolume"][0] == 0
    assert result["porosity"][1] == 0
    assert result["rock"][2] == 0
    rows = [[PROPERTIES[c][n] / UNCERTAINTIES[n] for c in COMPONENTS] for n in LOGS]
    for depth in range(3):
        values = [logs[name]["values"][depth] / UNCERTAINTIES[name] for name in LOGS]

        def misfit(shale, pores, values=values):
            point = (1 - shale - pores, shale, pores)
            return sum(
                (value - sum(a * b for a, b in zip(row, point, strict=True))) ** 2
                for row, value in zip(rows, values, strict=True)
            )

        best = misfit(result["shaleVolume"][depth], result["porosity"][depth])
        grid = min(misfit(i / 200, j / 200) for i in range(201) for j in range(201 - i))
        assert best <= grid + 1e-9
        assert result["misfit"][depth] == pytest.approx(best / 2)


def test_components_that_cannot_be_told_apart_are_named():
    data = given(logs_of([(0.2, 0.2)]))
    data["properties"]["shale"] = dict(data["properties"]["rock"])
    with pytest.raises(ValueError, match="apart: rock, shale\\.$"):
        run(data)
    # Two logs that lie on one line cannot place three components.
    data = given(logs_of([(0.2, 0.2)], ("density", "neutron")))
    data["properties"]["shale"] = {"density": 1825.0, "neutron": 0.5}
    with pytest.raises(ValueError, match="apart: rock, shale, fluid\\.$"):
        run(data)


def test_uncertainty_agrees_with_repeated_noise():
    source = random.Random(3)
    logs = logs_of([(0.4, 0.2)] * 4000)
    for name, log in logs.items():
        log["values"] = [value + source.gauss(0, UNCERTAINTIES[name]) for value in log["values"]]
    result = run(given(logs))
    for name, true in (("shaleVolume", 0.4), ("porosity", 0.2)):
        spread = sqrt(sum((value - true) ** 2 for value in result[name]) / 4000)
        assert spread == pytest.approx(result["uncertainties"][name], rel=0.05)
    # Expected differences give a mean misfit of one.
    assert sum(result["misfit"]) / 4000 == pytest.approx(1, abs=0.05)


def test_saturation_above_one_does_not_change_the_volumes_by_default():
    logs = logs_of([(0.1, 0.1)])
    plain, electric = run(given(logs)), run(given(logs, [3.0]))
    assert electric["saturation"][0] > 1
    assert electric["aboveOne"] == 1
    assert electric["porosity"] == plain["porosity"]
    assert "limited" not in electric
    assert "saturation" not in plain


def test_limit_of_saturation_solves_the_volumes_again():
    logs = logs_of([(0.1, 0.1), (0.1, 0.25)])
    result = run(given(logs, [3.0, 20.0], limit=True))
    assert result["limited"] == 1
    assert result["saturation"][0] <= 1
    assert result["porosity"][0] > result["porosityWithoutLimit"][0] == pytest.approx(0.1)
    assert result["porosity"][1] == pytest.approx(0.25)
    assert result["aboveOne"] == 0


def test_limited_solution_is_not_worse_than_a_grid():
    source = random.Random(5)
    volumes = [(0.5 + 0.5 * sin(i), (0.5 - 0.5 * sin(i)) * 0.3) for i in range(40)]
    logs = logs_of(volumes)
    for name, log in logs.items():
        log["values"] = [value + source.gauss(0, UNCERTAINTIES[name]) for value in log["values"]]
    resistivity = [source.uniform(0.3, 6) for _ in volumes]
    result = run(given(logs, resistivity, limit=True))
    assert result["limited"] > 10
    rows = [[PROPERTIES[c][n] / UNCERTAINTIES[n] for c in COMPONENTS] for n in LOGS]
    for depth, measured in enumerate(resistivity):
        values = [logs[name]["values"][depth] / UNCERTAINTIES[name] for name in LOGS]

        def total(shale, pores, values=values, measured=measured):
            point = (1 - shale - pores, shale, pores)
            lack = max(0.0, 1 - measured * (pores**2 / 0.1 + shale / 4))
            return (lack / 0.1) ** 2 + sum(
                (value - sum(a * b for a, b in zip(row, point, strict=True))) ** 2
                for row, value in zip(rows, values, strict=True)
            )

        found = total(result["shaleVolume"][depth], result["porosity"][depth])
        grid = min(total(i / 80, j / 80) for i in range(81) for j in range(81 - i))
        assert found <= grid + 1e-6


def test_no_spare_log_gives_no_misfit():
    result = run(given(logs_of([(0.2, 0.2)], ("gammaRay", "density"))))
    assert result["misfit"] is result["largeMisfit"] is result["worst"] is None
    assert result["porosity"] == [pytest.approx(0.2)]


def test_wrong_rock_is_seen_in_the_misfit():
    limestone = deepcopy(PROPERTIES)
    limestone["rock"].update(density=2710.0, slowness=47.5 * FOOT, gammaRay=10.0, neutron=0.0)
    logs = logs_of([(0.0, 0.02 + i / 1000) for i in range(50)], LOGS, limestone)
    logs["slowness"]["uncertainty"] = FOOT
    result = run(given(logs))
    # Porosity takes a part of the difference, so not every depth is marked.
    assert 15 < result["largeMisfit"] < 50
    assert result["worst"] == "slowness"


def test_every_depth_has_values_or_one_reason():
    logs = logs_of([(0.2, 0.2)] * 5 + [(1.0, 0.0)])
    logs["neutron"]["values"][0] = None
    logs["gammaRay"]["values"][1] = None
    resistivity = [10.0, 10.0, None, 0.0, 10.0, 10.0]
    result = run(given(logs, resistivity))
    assert [value is None for value in result["porosity"]] == [True, True] + [False] * 4
    assert result["excludedCounts"] == {"missing_neutron": 1, "missing_gammaRay": 1}
    counts = result["saturationExcludedCounts"]
    assert counts["missing_resistivity"] == counts["resistivity_not_positive"] == 1
    # With the limit resistivity takes part, so its gaps are gaps of the model.
    limited = run(given(logs, resistivity, limit=True))
    assert limited["used"] == 2
    assert limited["excludedCounts"]["missing_resistivity"] == 1


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"logs": logs_of([(0.2, 0.2)], ("density",))}, "at least two logs"),
        ({"logs": {"other": {"values": [1], "uncertainty": 1}}}, "Unknown log"),
        ({"largeMisfit": 0}, "limit of misfit"),
        ({"properties": {}}, "property is missing: rock, gammaRay"),
        ({"resistivity": {"values": [1.0, 2.0], "parameters": WATER}}, "same number of depths"),
        ({"resistivity": {"values": [1.0], "parameters": {}}}, "factor a must be"),
        ({"resistivity": {"values": [1.0], "parameters": WATER, "limit": True}}, "of resistivity"),
    ],
)
def test_refuses_wrong_input(change, message):
    with pytest.raises(ValueError, match=message):
        run({**given(logs_of([(0.2, 0.2)])), **change})


def test_refuses_logs_without_uncertainty_or_readings():
    logs = logs_of([(0.2, 0.2)])
    logs["density"]["uncertainty"] = 0
    with pytest.raises(ValueError, match="uncertainty of a log"):
        run(given(logs))
    logs = logs_of([(0.2, 0.2)])
    logs["density"]["values"] = [None]
    with pytest.raises(ValueError, match="No depth"):
        run(given(logs))


def test_equal_properties_on_an_edge_do_not_break_the_search():
    # Rock and shale look the same to these rows, and only the third tells them apart.
    volumes, edge = nearest_volumes([[1, 1, 9], [2, 2, 5], [0, 4, 0]], [0.5, 1.5, -3])
    assert edge
    assert min(volumes) >= 0
    assert sum(volumes) == pytest.approx(1)


@pytest.mark.parametrize("case", json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"])
def test_fixture_of_the_browser(case):
    assert run(case["input"]) == case["result"]
