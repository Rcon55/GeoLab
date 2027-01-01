import json
from pathlib import Path

import pytest

from geolab.petrophysics.water_saturation import archie, run, simandoux

FIXTURE = Path(__file__).parent / "fixtures" / "water_saturation_cases.json"
PARAMETERS = {"a": 1.0, "m": 2.0, "n": 2.0, "waterResistivity": 0.1, "shaleResistivity": 4.0}
DEPTH = {"resistivity": [10.0], "porosity": [0.2], "shaleVolume": [0.2]}


def calculate(equation="archie", parameters=None, **curves):
    given = {**PARAMETERS, **(parameters or {})}
    return run({"equation": equation, "parameters": given, **DEPTH, **curves})


def test_hand_calculation():
    # sqrt(0.1 / (0.04 * 10)).
    assert calculate()["saturation"] == [pytest.approx(0.5)]
    assert calculate("simandoux", shaleVolume=[0.0])["saturation"] == [pytest.approx(0.5)]
    # 0.4 S^2 + 0.05 S - 0.1 = 0.
    assert calculate("simandoux")["saturation"] == [pytest.approx(0.4414, abs=1e-4)]


@pytest.mark.parametrize("n", [1.0, 1.7, 2.0, 2.4])
@pytest.mark.parametrize("volume", [0.0, 0.05, 0.6, 1.0])
def test_root_satisfies_the_equation(n, volume):
    water = simandoux(7.0, 0.18, volume, 3.0, 0.08, 0.81, 1.9, n)
    conductivity = 0.18**1.9 * water**n / (0.81 * 0.08) + volume * water / 3.0
    assert conductivity == pytest.approx(1 / 7.0, rel=1e-12)
    if volume == 0:
        assert water == pytest.approx(archie(7.0, 0.18, 0.08, 0.81, 1.9, n), rel=1e-12)


def test_the_two_ways_to_the_root_agree():
    assert simandoux(7.0, 0.18, 0.3, 3.0, 0.08, n=2 + 1e-12) == pytest.approx(
        simandoux(7.0, 0.18, 0.3, 3.0, 0.08), rel=1e-9
    )


def test_saturation_above_one_is_kept_and_counted():
    result = calculate(parameters={"waterResistivity": 0.9}, resistivity=[10.0], porosity=[0.2])
    assert result["saturation"] == [pytest.approx(1.5)]
    assert result["aboveOne"] == 1


def test_every_depth_has_a_value_or_one_reason():
    result = calculate(
        "simandoux",
        resistivity=[None, 0.0, 10.0, 10.0, 10.0, 10.0, 10.0],
        porosity=[None, 0.2, None, 1.0, 0.2, 0.2, 0.2],
        shaleVolume=[0.2, 0.2, 0.2, 0.2, None, 1.1, 0.2],
    )
    assert [value is None for value in result["saturation"]] == [True] * 6 + [False]
    assert result["excludedCounts"] == {
        "missing_resistivity": 1,
        "resistivity_not_positive": 1,
        "missing_porosity": 1,
        "wrong_porosity": 1,
        "missing_shale_volume": 1,
        "wrong_shale_volume": 1,
    }
    # Archie does not read shale volume.
    assert calculate(shaleVolume=[None])["used"] == 1


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"equation": "other"}, "Unknown equation"),
        ({"parameters": {**PARAMETERS, "waterResistivity": None}}, "Water resistivity must be"),
        ({"parameters": {**PARAMETERS, "n": 0}}, "exponent n must be"),
        ({"parameters": {**PARAMETERS, "shaleResistivity": -1}}, "Shale resistivity must be"),
        ({"shaleVolume": None}, "curve is missing: shaleVolume"),
        ({"porosity": [0.2, 0.2]}, "same number of depths"),
        ({"resistivity": [None]}, "No depth"),
    ],
)
def test_refuses_wrong_input(change, message):
    with pytest.raises(ValueError, match=message):
        run({"equation": "simandoux", "parameters": PARAMETERS, **DEPTH, **change})


def test_water_resistivity_of_a_clean_water_sand():
    porosity = [0.15, 0.2, 0.25, 0.2, 0.3, None]
    data = {
        "task": "water",
        "parameters": {"a": 1.0, "m": 2.0},
        "porosity": porosity,
        # Water fills the pores, so Rt = Rw / phi^2. The fourth depth is shale.
        "resistivity": [0.07 / (value or 1) ** 2 for value in porosity],
        "shaleVolume": [0.0, 0.1, 0.2, 0.7, 0.1, 0.1],
        "shaleLimit": 0.2,
    }
    result = run(data)
    assert result["summary"]["median"] == pytest.approx(0.07)
    assert (result["used"], result["aboveShaleLimit"], result["unusable"]) == (4, 1, 1)
    assert run({**data, "shaleVolume": None})["used"] == 5
    for change, message in (
        ({"shaleLimit": None}, "limit of shale volume must be"),
        ({"shaleVolume": [0.9] * 6}, "No depth of the water-bearing"),
    ):
        with pytest.raises(ValueError, match=message):
            run({**data, **change})


@pytest.mark.parametrize("case", json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"])
def test_fixture_of_the_browser(case):
    assert run(case["input"]) == case["result"]
