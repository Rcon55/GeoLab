import json
from pathlib import Path

import pytest

from geolab.petrophysics.log_porosity import density_porosity, run, sonic_porosity

FIXTURE = Path(__file__).parent / "fixtures" / "log_porosity_cases.json"
FOOT = 1e-6 / 0.3048
#: Sandstone, fresh water and a shale, in SI units.
PARAMETERS = {
    "matrixDensity": 2650.0,
    "fluidDensity": 1000.0,
    "shaleDensity": 2450.0,
    "matrixSlowness": 55.5 * FOOT,
    "fluidSlowness": 189 * FOOT,
    "shaleSlowness": 100 * FOOT,
    "shaleNeutron": 0.35,
}


def calculate(method, volume=None, **curves):
    shale = {} if volume is None else {"shaleVolume": volume}
    return run({"method": method, "parameters": PARAMETERS, **curves, **shale})


@pytest.mark.parametrize(
    ("method", "curves", "volume", "total", "effective"),
    [
        # (2650 - 2320) / 1650, then minus 0.2 * 200 / 1650.
        ("density", {"density": [2320.0]}, 0.2, 0.2, 0.1757576),
        # (82.2 - 55.5) / 133.5, then minus 0.1 * 44.5 / 133.5.
        ("sonic", {"slowness": [82.2 * FOOT]}, 0.1, 0.2, 0.1666667),
        # Mean of 0.20 and 0.24, then minus 0.2 * (0.1212121 + 0.35) / 2.
        ("density_neutron", {"density": [2320.0], "neutron": [0.24]}, 0.2, 0.22, 0.1728788),
    ],
)
def test_hand_calculation(method, curves, volume, total, effective):
    clean = calculate(method, **curves)
    assert clean["total"] == clean["effective"] == [pytest.approx(total)]
    assert not clean["shaleCorrected"]
    shaly = calculate(method, [volume], **curves)
    assert shaly["total"] == [pytest.approx(total)]
    assert shaly["effective"] == [pytest.approx(effective, abs=1e-6)]


def test_compaction_divides_sonic_porosity():
    assert sonic_porosity(82.2, 55.5, 189, 1.25) == pytest.approx(0.16)


def test_every_depth_has_a_value_or_one_reason():
    result = calculate(
        "density",
        [0.0, 0.0, 0.0, None, 1.0, 1.2, 0.1],
        density=[None, 2700.0, 900.0, 2320.0, 2600.0, 2320.0, 2320.0],
    )
    assert [value is None for value in result["total"]] == [True] * 3 + [False] * 4
    assert result["excludedCounts"]["total"] == {
        "missing_density": 1,
        "not_positive": 1,
        "not_below_one": 1,
    }
    # The shale correction of the fifth depth is larger than its porosity.
    assert result["excludedCounts"]["effective"] == {
        "missing_density": 1,
        "not_positive": 2,
        "not_below_one": 1,
        "missing_shale_volume": 1,
        "wrong_shale_volume": 1,
    }
    assert result["used"] == {"total": 4, "effective": 1}


def test_a_negative_part_of_the_mean_is_not_replaced():
    # Density of a tight dolomite streak gives -0.0121 on the sandstone scale.
    result = calculate("density_neutron", density=[2670.0], neutron=[0.05])
    assert result["total"] == [pytest.approx((density_porosity(2670, 2650, 1000) + 0.05) / 2)]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"method": "other"}, "Unknown method"),
        ({"density": None}, "curve is missing: density"),
        ({"shaleVolume": [0.1, 0.2]}, "same number of depths"),
        ({"parameters": {**PARAMETERS, "fluidDensity": 2650.0}}, "above fluid density"),
        ({"parameters": {**PARAMETERS, "matrixDensity": None}}, "Matrix density must be"),
        ({"parameters": {**PARAMETERS, "shaleDensity": 0}}, "Shale density must be"),
        ({"density": [None]}, "No depth"),
        ({"density": [2700.0]}, "No depth"),
    ],
)
def test_refuses_density_input(change, message):
    data = {"method": "density", "density": [2320.0], "shaleVolume": [0.1]}
    with pytest.raises(ValueError, match=message):
        run({**data, "parameters": PARAMETERS, **change})


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"fluidSlowness": 55.5 * FOOT}, "above matrix slowness"),
        ({"compaction": 0.9}, "1 or more"),
        ({"compaction": None}, "1 or more"),
    ],
)
def test_refuses_sonic_parameters(change, message):
    with pytest.raises(ValueError, match=message):
        run(
            {
                "method": "sonic",
                "slowness": [82.2 * FOOT],
                "parameters": {**PARAMETERS, **change},
            }
        )


def test_refuses_neutron_porosity_of_shale_in_percent():
    with pytest.raises(ValueError, match="from 0 to 1"):
        run(
            {
                "method": "density_neutron",
                "density": [2320.0],
                "neutron": [0.2],
                "shaleVolume": [0.1],
                "parameters": {**PARAMETERS, "shaleNeutron": 35},
            }
        )


@pytest.mark.parametrize("case", json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"])
def test_fixture_of_the_browser(case):
    assert run(case["input"]) == case["result"]
