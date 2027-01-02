import json
from pathlib import Path

import pytest

from geolab.petrophysics.relative_permeability import corey, normalized, run

CASES = Path(__file__).parent / "fixtures" / "relative_permeability_cases.json"
LAST = {name: {"from": "last"} for name in ("s1r", "s2r", "kr1", "kr2")}


def typed(**values):
    return {name: {"from": "typed", "value": value} for name, value in values.items()}


def core(shares=(0, 0.2, 0.4, 0.6, 0.8, 1), n=(3, 2), ends=(0.4, 0.9), residual=(0.2, 0.3)):
    mobile = 1 - sum(residual)
    return {
        "sample": ["A"] * len(shares),
        "saturation": [residual[0] + share * mobile for share in shares],
        "kr1": [ends[0] * share ** n[0] for share in shares],
        "kr2": [ends[1] * (1 - share) ** n[1] for share in shares],
    }


def fit(rows, ends=LAST, **change):
    return run({"equation": "corey", "saturationPhase": 1, "rows": rows, "ends": ends, **change})


def both(rows):
    """Put two tables under one another."""
    return {name: [value for table in rows for value in table[name]] for name in rows[0]}


def test_reference_values():
    # (0.5 - 0.2) / (1 - 0.2 - 0.2) = 0.5, and 0.5 * 0.5^2 = 0.125.
    assert normalized(0.5, 0.2, 0.2) == pytest.approx(0.5)
    assert corey(0.5, 0.5, 2) == pytest.approx(0.125)
    for wrong in ((0.1, 0.2, 0.2), (0.9, 0.2, 0.2), (0.5, 0.5, 0.5), (0.5, -0.1, 0.2)):
        with pytest.raises(ValueError):
            normalized(*wrong)


@pytest.mark.parametrize("weights", ["log", "linear"])
def test_known_exponents_come_back(weights):
    result = fit(core(), weights=weights)
    water, oil = result["curves"]
    assert water["shape"]["n"] == pytest.approx(3, abs=1e-6)
    assert oil["shape"]["n"] == pytest.approx(2, abs=1e-6)
    assert (water["s1r"], water["s2r"]) == (pytest.approx(0.2), pytest.approx(0.3))
    assert (water["end"], oil["end"]) == (pytest.approx(0.4), pytest.approx(0.9))
    # The two end points and the zeros do not take part.
    assert (water["points"], water["zeros"], water["wrongWay"]) == (4, 1, 0)
    assert water["errors"]["log"] == pytest.approx(0, abs=1e-6)
    assert water["line"][0] == [pytest.approx(0.2), 0]
    assert water["line"][-1] == [pytest.approx(0.7), pytest.approx(0.4)]
    assert oil["line"][-1] == [pytest.approx(0.2), pytest.approx(0.9)]
    assert len(result["points"]) == 12
    assert [point["fitted"] for point in result["points"][:6]] == [False] + [True] * 4 + [False]


def test_saturation_of_the_other_phase():
    rows = core()
    rows["saturation"] = [1 - value for value in rows["saturation"]]
    result = fit(rows, saturationPhase=2)
    assert result["curves"][0]["shape"]["n"] == pytest.approx(3, abs=1e-6)
    assert result["points"][0]["s1"] == pytest.approx(0.2)


def test_residual_saturation_moves_the_exponent():
    down, up = fit(core())["curves"][0]["shifted"]
    # A larger residual brings the points closer to it, so the same kr needs a smaller exponent.
    assert down > 3 > up


def test_branches_and_experiments_are_separate():
    first, second = core(), core(n=(4, 2))
    first["branch"], second["branch"] = ["drainage"] * 6, ["imbibition"] * 6
    curves = fit(both([first, second]))["curves"]
    assert [(curve["branch"], round(curve["shape"]["n"], 6)) for curve in curves] == [
        ("drainage", 3), ("drainage", 2), ("imbibition", 4), ("imbibition", 2),
    ]  # fmt: skip


def test_every_left_out_measurement_has_its_reason():
    rows = {
        "sample": ["A", "A", "A", "A", "A", "A", "A", None, "A", "A", "A"],
        "saturation": [0.2, 0.3, 0.4, 0.5, 0.6, 0.9, None, 0.4, 1.2, 0.5, 0.45],
        "kr1": [0.0, 0.01, 0.05, 0.12, 0.2, 0.5, 0.1, 0.1, 0.1, -0.1, None],
    }
    result = fit(rows, typed(s1r=0.2, s2r=0.3, kr1=0.4, kr2=1))
    assert result["excludedCounts"] == {
        "missing_sample": 1, "missing_saturation": 1, "saturation_out_of_range": 1,
        "negative_value": 1, "beyond_residual": 1, "missing_value": 1,
    }  # fmt: skip
    assert [point["row"] for point in result["points"]] == [0, 1, 2, 3, 4]
    assert len(result["curves"]) == 1


def test_values_above_one_and_a_wrong_direction_stay():
    rows = core(ends=(1.4, 1))
    rows["kr1"][2], rows["kr1"][3] = rows["kr1"][3], rows["kr1"][2]
    water = fit(rows)["curves"][0]
    assert (water["aboveOne"], water["wrongWay"], water["points"]) == (1, 1, 4)


def test_end_points_are_never_invented():
    rows = core()
    # The residual saturation is typed beyond the last point, so nothing was measured there.
    ends = {**LAST, **typed(s2r=0.2)}
    with pytest.raises(ValueError, match="No curve has"):
        fit({**rows, "kr2": [None] * 6}, ends)
    water, oil = fit(rows, ends)["curves"]
    assert (water["reason"], water["shape"], oil["reason"]) == ("no_end_point", None, None)
    assert oil["shape"]["n"] > 2
    # Oil is above zero at the last point, yet the typed end of water works.
    assert fit(rows, {**ends, **typed(kr1=0.5)})["curves"][0]["reason"] is None


def test_ends_from_columns():
    rows = {
        **core(),
        "s1r": [0.2] * 6,
        "s2r": [None, 0.3, 0.3, None, None, None],
        "kr1e": [0.4] * 6,
    }
    ends = {name: {"from": "column"} for name in ("s1r", "s2r", "kr1")} | {"kr2": {"from": "last"}}
    assert fit(rows, ends)["curves"][0]["shape"]["n"] == pytest.approx(3, abs=1e-6)
    second = core()
    second["sample"] = ["B"] * 6
    torn = both(
        [
            {**rows},
            {**second, "s1r": [0.1, 0.2, 0.2, 0.2, 0.2, 0.2], "s2r": [None] * 6, "kr1e": [0.4] * 6},
        ]
    )
    reasons = [curve["reason"] for curve in fit(torn, ends)["curves"]]
    assert reasons == [None, None, "conflicting_end", "conflicting_end"]


def test_an_experiment_with_wrong_residuals_or_few_points_is_refused():
    rows = both([core(), {**core((0, 0.3, 0.6, 1)), "sample": ["B"] * 4}])
    curves = fit(rows)["curves"]
    assert [curve["reason"] for curve in curves] == [None, None, "few_points", "few_points"]
    assert curves[2]["end"] == pytest.approx(0.4)
    with pytest.raises(ValueError):
        fit(core(), {**LAST, **typed(s1r=0.6, s2r=0.5)})


def test_exponent_at_its_limit_is_marked():
    rows = core()
    rows["kr1"] = [0, 0.39, 0.392, 0.395, 0.398, 0.4]
    water = fit(rows)["curves"][0]
    assert (water["shape"]["n"], water["bound"]) == (0.5, ["n"])


def test_curve_without_measurements():
    data = {
        "equation": "corey",
        "ends": {"s1r": 0.2, "s2r": 0.2, "kr1": 0.5, "kr2": 1},
        "shapes": [{"n": 2}, {"n": 3}],
    }
    result = run(data)
    water, oil = result["curves"]
    middle = [kr for s, kr in water["line"] if s == pytest.approx(0.5)]
    assert middle == [pytest.approx(0.125)]
    assert [kr for s, kr in oil["line"] if s == pytest.approx(0.5)] == [pytest.approx(0.125)]
    assert result["points"] == []
    for wrong in ({"ends": {**data["ends"], "s2r": 0.8}}, {"shapes": [{"n": 0}, {"n": 2}]}):
        with pytest.raises(ValueError):
            run({**data, **wrong})


def test_shared_fixture():
    for case in json.loads(CASES.read_text(encoding="utf-8"))["cases"]:
        assert json.loads(json.dumps(run(case["input"]))) == case["result"]
