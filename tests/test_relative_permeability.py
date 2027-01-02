import json
from pathlib import Path

import pytest

from geolab.petrophysics.relative_permeability import (
    _chance,
    corey,
    let,
    normalized,
    run,
)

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


SHARES = (0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1)


def s_shaped(shapes=((3, 4, 1.5), (2, 1, 2)), shares=SHARES):
    rows = core(shares)
    rows["kr1"] = [let(x, 0.4, *shapes[0]) for x in shares]
    rows["kr2"] = [let(1 - x, 0.9, *shapes[1]) for x in shares]
    return rows


def test_reference_let():
    # 0.5^2 / (0.5^2 + 1 * 0.5^2) = 0.5, and the end is 0.5.
    assert let(0.5, 0.5, 2, 1, 2) == pytest.approx(0.25)
    assert (let(0, 0.5, 2, 1, 2), let(1, 0.5, 2, 1, 2)) == (0, 0.5)


@pytest.mark.parametrize("weights", ["log", "linear"])
def test_known_let_comes_back_and_beats_corey(weights):
    for curve, known in zip(
        fit(s_shaped(), equation="let", weights=weights)["curves"],
        ((3, 4, 1.5), (2, 1, 2)),
        strict=True,
    ):
        assert list(curve["shape"].values()) == pytest.approx(known, rel=1e-4)
        assert (curve["bound"], curve["loose"]) == ([], [])
        assert curve["rival"]["clear"] is True
        assert curve["rival"]["adjusted"][weights] > curve["adjusted"][weights]
        assert curve["shifted"][0] > curve["shape"]["L"] > curve["shifted"][1]


def test_let_is_not_preferred_on_corey_data():
    rows = core(SHARES)
    noise = (1, 1.15, 0.9, 1.1, 0.88, 1.12, 0.93, 1)
    rows["kr1"] = [value * factor for value, factor in zip(rows["kr1"], noise, strict=True)]
    for curve in fit(rows, equation="let")["curves"]:
        assert curve["rival"]["clear"] is False
    water = fit(rows, equation="let")["curves"][0]
    alone = fit(rows)["curves"][0]
    # The same points give the same Corey curve.
    assert water["rival"]["shape"] == alone["shape"]
    assert water["rival"]["line"] == alone["line"]
    assert alone["rival"] is None
    # sqrt(sum / (6 - 1)) against sqrt(sum / 6).
    assert alone["adjusted"]["log"] == pytest.approx(alone["errors"]["log"] * (6 / 5) ** 0.5)


def test_chance_of_a_gain():
    # Halved error at 7 points: F = (4 - 1) / 2 / (1 / 4) = 6, and P(F(2, 4) > 6) = 1 / 16.
    assert _chance(7, 0.2, 0.1) == pytest.approx(1 / 16)
    assert _chance(5, 0.2, 0.1) == pytest.approx(1 / 4)
    assert (_chance(7, 0.1, 0.1), _chance(7, 1e-9, 1e-12)) == (1, 1)


def test_let_needs_five_points_and_marks_its_parameters():
    with pytest.raises(ValueError, match="No curve has enough points"):
        fit(core(), equation="let")
    # A step: the curve is steeper than the limits allow.
    rows = core(SHARES)
    rows["kr1"] = [0, 1e-9, 1e-6, 1e-4, 0.3, 0.399, 0.3999, 0.4]
    assert fit(rows, equation="let")["curves"][0]["bound"]
    # All points lie near the residual saturation, so nothing tells T.
    near = (0, 0.02, 0.04, 0.06, 0.08, 0.1, 1)
    rows = s_shaped(((2, 2, 2), (2, 1, 2)), near)
    rows["kr1"] = [v * f for v, f in zip(rows["kr1"], (1, 1.2, 0.85, 1.1, 0.9, 1.1, 1), strict=True)]
    water = fit(rows, equation="let")["curves"][0]
    assert "T" in water["loose"] + water["bound"]


def test_let_from_typed_parameters():
    shapes = [{"L": 2, "E": 1, "T": 2}, {"L": 3, "E": 2, "T": 1}]
    ends = {"s1r": 0.2, "s2r": 0.2, "kr1": 0.5, "kr2": 1}
    water, _ = run({"equation": "let", "ends": ends, "shapes": shapes})["curves"]
    assert dict(map(tuple, water["line"]))[0.5] == pytest.approx(0.25)
    with pytest.raises(ValueError, match="positive"):
        run({"equation": "let", "ends": ends, "shapes": [{"L": 2, "E": 0, "T": 2}, shapes[1]]})
