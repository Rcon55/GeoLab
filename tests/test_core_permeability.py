import json
from math import exp, log10
from pathlib import Path

import pytest

from geolab.petrophysics.core_permeability import (
    class_of,
    discrete_rock_type,
    flow_zone_indicator,
    normalized_porosity,
    permeability_from_fzi,
    permeability_from_r35,
    rock_quality_index,
    run,
    winland_r35,
)

FIXTURE = Path(__file__).parent / "fixtures" / "core_permeability_cases.json"
MD = 9.869233e-16
UM = 1e-6


def calculate(samples, limits=(1 * UM,), **options):
    """Samples are (name, porosity, permeability in mD)."""
    names, porosity, permeability = zip(*samples, strict=True)
    rows = {
        "sample": list(names),
        "porosity": list(porosity),
        "permeability": [None if k is None else k * MD for k in permeability],
        **options.pop("columns", {}),
    }
    return run({"rows": rows, "limits": list(limits), **options})


def with_fzi(name, fzi, porosity):
    return (name, porosity, permeability_from_fzi(fzi * UM, porosity) / MD)


def test_reference_sample():
    # 0.0314 sqrt(100 / 0.2) = 0.702; 0.2 / 0.8 = 0.25; 0.702 / 0.25 = 2.81.
    assert rock_quality_index(100 * MD, 0.2) == pytest.approx(0.702 * UM, rel=1e-3)
    assert normalized_porosity(0.2) == pytest.approx(0.25)
    fzi = flow_zone_indicator(100 * MD, 0.2)
    assert fzi == pytest.approx(2.81 * UM, rel=1e-3)
    assert permeability_from_fzi(fzi, 0.2) == pytest.approx(100 * MD, rel=1e-12)
    # 2 ln 2.81 + 10.6 = 12.67.
    assert discrete_rock_type(fzi) == 13


@pytest.mark.parametrize(
    ("permeability", "porosity"),
    [(0, 0.2), (-1, 0.2), (float("nan"), 0.2), (1, 0), (1, 1), (1, float("inf"))],
)
def test_impossible_values_are_refused(permeability, porosity):
    with pytest.raises(ValueError):
        flow_zone_indicator(permeability, porosity)


def test_a_value_on_the_limit_belongs_to_the_upper_class():
    assert [class_of(value, [0.5, 2]) for value in (0.4, 0.5, 1.9, 2, 9)] == [0, 1, 1, 2, 2]


def test_two_rocks_have_less_scatter_apart_than_on_one_line():
    low = [with_fzi(f"a{i}", 0.5, 0.1 + i / 50) for i in range(5)]
    high = [with_fzi(f"b{i}", 5, 0.1 + i / 50) for i in range(5)]
    result = calculate(low + high)
    assert [item["mean"] / UM for item in result["classes"]] == [
        pytest.approx(0.5),
        pytest.approx(5),
    ]
    assert result["scatter"]["deviation"] == pytest.approx(0, abs=1e-12)
    # Both rocks lie one decade of log k from the line between them: sqrt(10 / 8).
    assert result["straight"]["scatter"]["deviation"] == pytest.approx((10 / 8) ** 0.5, rel=1e-2)
    line = result["classes"][1]["line"]
    assert [line[0][0], line[-1][0]] == [0.1, pytest.approx(0.18)]
    assert line[-1][1] == pytest.approx(high[-1][2] * MD)


def test_scatter_around_the_logarithmic_mean():
    # FZI of 1 and 4 give a mean of 2. Each is log10 4 away in log k: sqrt(2 x^2 / 1).
    result = calculate([with_fzi("a", 1, 0.2), with_fzi("b", 4, 0.2)], [0.1 * UM])
    empty, own = result["classes"]
    assert own["mean"] == pytest.approx(2 * UM)
    assert own["scatter"]["deviation"] == pytest.approx(2**0.5 * log10(4))
    assert own["scatter"]["factor"] == pytest.approx(10 ** (2**0.5 * log10(4)))
    assert own["few"] and own["line"] == [] and result["straight"] is None
    assert (empty["count"], empty["few"], empty["mean"], empty["scatter"]) == (0, False, None, None)


def test_unsuitable_rows_are_counted_and_nothing_is_averaged():
    rows = [
        ("a", 0.2, 10), ("a", 0.2, 10), ("b", 0.2, 10), ("b", 0.2, 20), ("c", None, 10),
        ("d", 0.2, None), ("e", 0.2, 0), ("f", 20, 10), (None, 0.2, 10), ("g", 0, 10),
    ]  # fmt: skip
    result = calculate(rows)
    assert [item["sample"] for item in result["samples"]] == ["a"]
    assert result["repeats"] == 1
    assert result["excludedCounts"] == {
        "conflicting_values": 2, "missing_porosity": 1, "missing_permeability": 1,
        "invalid_permeability": 1, "invalid_porosity": 2, "missing_sample": 1,
    }  # fmt: skip


def test_one_name_in_two_wells_is_two_samples():
    rows = [("1", 0.2, 10), ("1", 0.2, 90)]
    assert len(calculate(rows, columns={"well": ["A", "B"]})["samples"]) == 2


def test_one_test_condition_is_chosen():
    rows, columns = [("a", 0.2, 10), ("a", 0.19, 5)], {"condition": ["800", "4300"]}
    with pytest.raises(ValueError, match="one test condition"):
        calculate(rows, columns=columns)
    result = calculate(rows, columns=columns, condition="4300")
    assert [item["row"] for item in result["samples"]] == [1]
    assert result["excludedCounts"] == {"other_condition": 1}


@pytest.mark.parametrize(
    "limits", [[], [UM] * 2, [2 * UM, UM], [0], [None], [i for i in range(1, 9)]]
)
def test_wrong_limits_are_refused(limits):
    with pytest.raises(ValueError):
        calculate([("a", 0.2, 10)], limits)


def test_preset_puts_limits_between_rock_types():
    rows = [with_fzi("a", 1, 0.2), with_fzi("b", 2.81, 0.2)]
    preset = calculate(rows, task="preset")
    # Types 11 and 13: limits at 11.5 and 12.5.
    assert (preset["types"], preset["step"]) == ([11, 13], 1)
    assert preset["limits"] == [pytest.approx(exp(x / 2) * UM) for x in (0.9, 1.9)]
    assert len(calculate(rows, preset["limits"])["classes"]) == 3


def test_preset_takes_wider_steps_for_many_types():
    rows = [with_fzi("a", 0.01, 0.1), with_fzi("b", 50, 0.1)]
    preset = calculate(rows, task="preset")
    assert preset["step"] == 4
    assert 1 <= len(preset["limits"]) <= 7
    one = calculate(rows[:1], task="preset")
    assert one["limits"] == []


def test_winland_reference_sample():
    # 0.732 + 0.588 * 2 - 0.864 * 1.30103 = 0.7839; 10 ** 0.7839 = 6.08.
    r35 = winland_r35(100 * MD, 0.2)
    assert r35 == pytest.approx(6.08 * UM, rel=1e-3)
    assert permeability_from_r35(r35, 0.2) == pytest.approx(100 * MD, rel=1e-12)
    with pytest.raises(ValueError):
        winland_r35(0, 0.2)
    with pytest.raises(ValueError):
        permeability_from_r35(-1, 0.2)


def test_r35_classes_name_the_kind_of_permeability():
    rows = [
        (name, porosity, permeability_from_r35(r35 * UM, porosity) / MD)
        for name, r35, porosity in [("a", 1, 0.1), ("b", 1, 0.2), ("c", 2.0001, 0.2), ("d", 8, 0.1)]
    ]
    result = calculate(rows, [0.5 * UM, 2 * UM], equation="r35", permeabilityKind="klinkenberg")
    assert (result["equation"], result["permeabilityKind"]) == ("r35", "klinkenberg")
    assert [item["class"] for item in result["samples"]] == [1, 1, 2, 2]
    assert result["classes"][1]["mean"] == pytest.approx(1 * UM)
    assert result["classes"][1]["scatter"]["deviation"] == pytest.approx(0, abs=1e-12)
    assert result["classes"][1]["line"][-1][1] == pytest.approx(rows[1][2] * MD)
    for wrong in [
        {"equation": "r35"},
        {"equation": "pittman"},
        {"equation": "r35", "permeabilityKind": "air", "task": "preset"},
    ]:
        with pytest.raises(ValueError):
            calculate(rows, **wrong)


def test_curve_on_the_line_of_one_class():
    """Hand check: FZI 2.81 um at 20 % gives 100 mD. At 10 % k is 1/8 * (0.8/0.9)^2 of that."""
    mean = flow_zone_indicator(100 * MD, 0.2)
    curve = {"task": "curve", "mean": mean, "classPorosity": [0.15, 0.2]}
    result = run({**curve, "porosity": [0.2, 0.1, None, 0.0, 1.2, 0.25]})
    k = result["permeability"]
    assert k[0] == pytest.approx(100 * MD)
    assert k[1] == pytest.approx(100 * MD / 8 * (0.8 / 0.9) ** 2)
    assert k[2:5] == [None] * 3
    assert (result["used"], result["belowClass"], result["aboveClass"]) == (3, 1, 1)
    assert result["excludedCounts"] == {"missing_porosity": 1, "wrong_porosity": 2}
    assert result["summary"]["median"] == pytest.approx(100 * MD)
    r35 = winland_r35(100 * MD, 0.2)
    back = run({**curve, "equation": "r35", "mean": r35, "porosity": [0.2]})
    assert back["permeability"] == [pytest.approx(100 * MD)]


@pytest.mark.parametrize(
    "change",
    [{"mean": None}, {"mean": 0}, {"classPorosity": None}, {"classPorosity": [0.3, 0.2]}]
    + [{"porosity": []}, {"porosity": [None, 0]}, {"equation": "kozeny"}],
)
def test_curve_without_a_class_or_porosity_is_refused(change):
    data = {"task": "curve", "mean": 1e-6, "classPorosity": [0.1, 0.2], "porosity": [0.1]}
    with pytest.raises(ValueError):
        run(data | change)


def test_shared_fixture():
    for case in json.loads(FIXTURE.read_text())["cases"]:
        assert json.loads(json.dumps(run(case["input"]))) == case["result"]
