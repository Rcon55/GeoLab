import json
from math import log, sqrt
from pathlib import Path

import pytest

from geolab.petrophysics.leverett import (
    Step,
    errors,
    fit,
    leverett_j,
    predict,
    pressure_from_j,
    run,
    wetting_angle_deg,
)

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/leverett_cases.json").read_text(encoding="utf-8")
)
REFERENCE = FIXTURE["reference"]
MD = 9.869233e-16


def steps(samples, curve):
    """Steps of samples that follow curve(J), given as lists of J."""
    return [
        Step(row, f"S{index}", log(j), curve(j), 1 / len(values))
        for index, values in enumerate(samples)
        for row, j in enumerate(values)
    ]


def table(rows, **changes):
    names = ("sample", "pressure", "saturation", "porosity", "permeability")
    return {
        "steps": {name: [row[i] for row in rows] for i, name in enumerate(names)},
        "conditions": {"tension": 0.03, "angle": 0},
        "saturationPhase": "wetting",
        "forms": ["piecewise"],
        "knots": 3,
        **changes,
    }


def plain(name="A", porosity=0.2, permeability=2e-13):
    return [
        (name, pressure, saturation, porosity, permeability)
        for pressure, saturation in ((15e3, 0.8), (30e3, 0.6), (60e3, 0.4))
    ]


def close(actual, expected, tolerance):
    if isinstance(expected, dict):
        assert actual.keys() == expected.keys()
        for key in expected:
            close(actual[key], expected[key], tolerance)
    elif isinstance(expected, list):
        assert len(actual) == len(expected)
        for one, two in zip(actual, expected, strict=True):
            close(one, two, tolerance)
    elif isinstance(expected, float):
        assert actual == pytest.approx(expected, rel=tolerance, abs=tolerance)
    else:
        assert actual == expected


def test_reference_sample_and_inverse():
    sample = [REFERENCE[name] for name in ("porosity", "permeability", "tension", "angle")]
    assert sqrt(sample[1] / sample[0]) == pytest.approx(1e-6)
    for pressure, j in zip(REFERENCE["pressure"], REFERENCE["J"], strict=True):
        assert leverett_j(pressure, *sample) == pytest.approx(j)
        assert pressure_from_j(j, *sample) == pytest.approx(pressure)
    # A quarter of the permeability halves the length and doubles the pressure.
    sample[1] /= 4
    assert pressure_from_j(1, *sample) == pytest.approx(60e3)


def test_conditions_are_checked():
    assert wetting_angle_deg(140, through_wetting=False) == 40
    for angle in (90, 140, -1, float("nan"), None, True):
        with pytest.raises(ValueError, match="Contact angle"):
            leverett_j(1e4, 0.2, 1e-13, 0.03, angle)
    for values in ((0, 0.2, 1e-13, 0.03), (1, 0, 1e-13, 0.03), (1, 1.2, 1e-13, 0.03),
                   (1, 0.2, -1, 0.03), (1, 0.2, 1e-13, float("inf"))):
        with pytest.raises(ValueError, match="must"):
            leverett_j(*values, 0)


def test_units_of_the_source_do_not_change_j():
    pascal = leverett_j(100 * 1e3, 0.2, 100 * MD, 0.072, 0)
    # 100 kPa is 14.5038 psi. The oilfield constant 0.21645 belongs to psi, mD and dyn/cm.
    assert pascal == pytest.approx(0.21645 * 14.5038 / 72 * sqrt(100 / 0.2), rel=1e-3)


def test_every_exclusion_has_a_reason():
    rows = [
        *plain(),
        ("A", 0, 1.0, 0.2, 2e-13),
        ("A", None, 0.5, 0.2, 2e-13),
        ("A", 1e3, None, 0.2, 2e-13),
        ("A", 1e3, 1.01, None, None),
        (None, 1e3, 0.5, 0.2, 2e-13),
        ("B", 1e3, 0.9, 0.2, 1e-13),
        ("B", 2e3, 0.8, 0.2, 2e-13),
        ("C", 1e3, 0.9, None, 1e-13),
        ("D", 1e3, 0.9, 20, 1e-13),
        ("E", 1e3, 0.9, 0.2, 1e-13),
        ("F", 1e3, 0.9, 0.2, 0),
    ]
    result = run(table(rows))
    assert result["rows"] == [0, 1, 2]
    assert result["J"] == pytest.approx([0.5, 1, 2])
    assert result["excludedSteps"] == [
        {"row": 3, "reason": "nonpositive_pressure"},
        {"row": 4, "reason": "missing_pressure"},
        {"row": 5, "reason": "missing_saturation"},
        {"row": 6, "reason": "saturation_out_of_range"},
        {"row": 7, "reason": "missing_sample"},
    ]
    assert [(item["sample"], item["reason"]) for item in result["excludedSamples"]] == [
        ("B", "conflicting_permeability"),
        ("C", "missing_porosity"),
        ("D", "invalid_porosity"),
        ("E", "few_steps"),
        ("F", "invalid_permeability"),
    ]


def test_branches_are_not_combined():
    data = table([*plain(), *plain()])
    data["steps"]["branch"] = ["drainage"] * 3 + ["imbibition"] * 3
    with pytest.raises(ValueError, match="Choose one branch"):
        run(data)
    result = run({**data, "branch": "imbibition"})
    assert result["rows"] == [3, 4, 5]
    assert result["excludedStepCounts"] == {"other_branch": 3}


def test_saturation_of_the_other_phase_and_refusals():
    rows = [(n, p, 1 - s, phi, k) for n, p, s, phi, k in plain()]
    result = run(table(rows, saturationPhase="nonwetting"))
    assert result["saturation"] == pytest.approx([0.8, 0.6, 0.4])
    with pytest.raises(ValueError, match="saturation phase"):
        run(table(rows, saturationPhase=None))
    with pytest.raises(ValueError, match="no usable steps"):
        run(table([("A", 0, 1, 0.2, 1e-13)]))
    with pytest.raises(ValueError, match="at least one form"):
        run(table(rows, forms=[]))
    with pytest.raises(ValueError, match="lower saturation limit"):
        run(table(plain(), forms=["power"], lowerLimit=1))
    with pytest.raises(ValueError, match="number of knots"):
        run(table(plain(), knots=9))
    with pytest.raises(ValueError, match="same number of rows"):
        run({**table(plain()), "steps": {**table(plain())["steps"], "pressure": [1]}})
    # Two steps at one pressure do not define a curve.
    same = [("A", 1e4, s, 0.2, 1e-13) for s in (0.5, 0.6)]
    for form in ("threshold", "piecewise"):
        with pytest.raises(ValueError, match="two different values of J"):
            run(table(same, forms=[form]))


GRID = [[0.05 * 2**i for i in range(9)], [0.07 * 2**i for i in range(8)]]
SHAPES = {
    "power": ({"a": 0.04, "b": 2.0}, lambda j: (j / 0.04) ** -0.5),
    "threshold": ({"Je": 0.15, "lambda": 0.7}, lambda j: min(1.0, (0.15 / j) ** 0.7)),
    "smooth": ({"alpha": 3.0, "n": 1.8}, lambda j: (1 + (3 * j) ** 1.8) ** (1 / 1.8 - 1)),
}


@pytest.mark.parametrize("form", SHAPES)
@pytest.mark.parametrize("fixed", [True, False])
def test_known_parameters_are_recovered(form, fixed):
    known, shape = SHAPES[form]
    data = steps(GRID, lambda j: 0.1 + 0.9 * shape(j))
    result = fit(form, data, lower=0.1 if fixed else None)
    assert result["parameters"] == pytest.approx({**known, "Swr": 0.1}, rel=2e-3)
    assert result["flags"] == {}
    assert predict(result, [step.log_j for step in data]) == pytest.approx(
        [step.saturation for step in data], abs=1e-4
    )


def test_large_data_start_from_a_part_of_the_steps():
    grid = [[0.05 * 10 ** (3 * (i + shift / 50) / 60) for i in range(60)] for shift in range(50)]
    result = fit("threshold", steps(grid, lambda j: min(1.0, (0.15 / j) ** 0.7)), lower=0)
    assert result["parameters"] == pytest.approx({"Je": 0.15, "lambda": 0.7, "Swr": 0}, rel=1e-4)


def test_limits_of_a_fit_are_marked():
    tail = [[0.5 * 2**i for i in range(6)]] * 2
    result = fit("threshold", steps(tail, lambda j: (0.15 / j) ** 0.7))
    assert result["flags"] == {"Je": "undetermined"}
    plateau = [[0.01, 0.02, 0.05]] * 2
    result = fit("threshold", steps(plateau, lambda _: 1.0))
    assert result["flags"]["lambda"] in ("undetermined", "bound")
    cliff = steps([[0.1, 0.2, 0.3, 0.301, 0.4, 0.5]] * 2, lambda j: 1.0 if j <= 0.3 else 0.0)
    assert fit("threshold", cliff)["flags"]["lambda"] == "bound"


def test_a_long_curve_does_not_dominate():
    long = [0.1 * 1.05**i for i in range(100)]
    short = [0.1 * 3**i for i in range(5)]
    data = steps([long, short], lambda j: 0.5)
    data = [step._replace(saturation=0.3) if step.sample == "S1" else step for step in data]
    assert sum(step.weight for step in data if step.sample == "S0") == pytest.approx(1)
    report = errors(data, [0.5] * len(data), [True] * len(data))
    assert report["bias"] == pytest.approx(0.1)
    # The same long curve with five of its steps gives the same common curve in the middle.
    full = predict(fit("smooth", data), [log(1)])[0]
    thin = [s for s in data if s.sample == "S1" or s.row % 20 == 0]
    counts = {"S0": 5, "S1": 5}
    thin = [step._replace(weight=1 / counts[step.sample]) for step in thin]
    assert predict(fit("smooth", thin), [log(1)])[0] == pytest.approx(full, abs=0.02)


def test_piecewise_medians_of_the_handbook():
    values = {0.5: (0.92, 0.90, 0.88), 1: (0.68, 0.70, 0.72), 4: (0.32, 0.30, 0.28)}
    data = [
        Step(0, f"S{i}", log(j), column[i], 1 / 3) for i in range(3) for j, column in values.items()
    ]
    result = fit("piecewise", data, knots=4)
    knots = result["parameters"]["knots"]
    assert [knot["J"] for knot in knots] == pytest.approx([0.5, 1, 2, 4])
    assert [knot["S"] for knot in knots] == pytest.approx([0.9, 0.7, 0.5, 0.3])
    assert [knot["samples"] for knot in knots] == [3, 3, 3, 3]
    assert predict(result, [log(2), log(0.4), log(4.1)]) == [pytest.approx(0.5), None, None]
    rising = [step._replace(saturation=1 - step.saturation) for step in data]
    assert fit("piecewise", rising)["flags"] == {"knots": "not_decreasing"}


def test_forms_are_compared_on_the_same_steps():
    data = table(
        [
            (name, pressure, saturation, 0.2, 2e-13)
            for name in "AB"
            for pressure, saturation in
            ((1e3, 1), (2e3, 1), (5e3, 1), (15e3, 0.7), (60e3, 0.3), (240e3, 0.2))
        ],
        forms=["power", "threshold", "smooth", "piecewise", "power"],
        lowerLimit=None,
    )
    result = run(data)
    forms = {item["form"]: item for item in result["forms"]}
    assert len(result["forms"]) == 4
    power = forms["power"]
    assert power["outside"] > 0
    assert result["commonSteps"] == len(result["rows"]) - power["outside"]
    assert all(value is None or value <= 1 for value in power["predicted"])
    for item in forms.values():
        assert sum(sample["steps"] for sample in item["errors"]["samples"]) == result["commonSteps"]
        low, high = min(result["J"]), max(result["J"])
        assert all(low * 0.999 <= j <= high * 1.001 and 0 <= s <= 1 for j, s in item["line"])


def test_shared_fixture():
    result = run(FIXTURE["data"])
    close(json.loads(json.dumps(result)), FIXTURE["result"], FIXTURE["tolerance"])
    checked = run({**FIXTURE["data"], "leaveOut": "sample"})["prediction"]
    close(json.loads(json.dumps(checked)), FIXTURE["prediction"], FIXTURE["tolerance"])


def test_shared_fixture_has_a_known_answer():
    # The synthetic samples follow Je = 0.15, lambda = 0.7 and Swr = 0.1 with a fixed deviation.
    parameters = FIXTURE["result"]["forms"][1]["parameters"]
    assert parameters == pytest.approx({"Je": 0.15, "lambda": 0.7, "Swr": 0.1}, rel=0.15)


def synthetic(**changes):
    return {**FIXTURE["data"], "forms": ["threshold", "smooth", "piecewise"], "lowerLimit": 0.1, **changes}


def test_a_left_out_sample_does_not_affect_its_own_prediction():
    data = synthetic(leaveOut="sample")
    before = run(data)
    name = before["samples"][2]["sample"]
    own = [i for i, row in enumerate(before["rows"]) if data["steps"]["sample"][row] == name]
    changed = {
        **data["steps"],
        "saturation": [
            value * 0.5 if sample == name else value
            for value, sample in zip(
                data["steps"]["saturation"], data["steps"]["sample"], strict=True
            )
        ],
    }
    after = run({**data, "steps": changed})
    for one, two in zip(before["prediction"]["forms"], after["prediction"]["forms"], strict=True):
        assert [one["predicted"][i] for i in own] == [two["predicted"][i] for i in own]
        assert one["predicted"] != two["predicted"]


def test_prediction_equals_a_separate_fit_and_is_not_extended():
    data = synthetic(leaveOut="sample")
    result = run(data)
    prediction = result["prediction"]
    assert (prediction["by"], prediction["groups"], prediction["refused"]) == ("sample", 5, [])
    name = result["samples"][0]["sample"]
    keep = [i for i, sample in enumerate(data["steps"]["sample"]) if sample != name]
    alone = run(
        synthetic(steps={key: [column[i] for i in keep] for key, column in data["steps"].items()})
    )
    own = [i for i, row in enumerate(result["rows"]) if data["steps"]["sample"][row] == name]
    for form, separate in zip(prediction["forms"], alone["forms"], strict=True):
        low, high = separate["range"]
        for i in own:
            j, value = result["J"][i], form["predicted"][i]
            if not low <= j <= high:
                assert value is None
            elif form["form"] == "threshold":
                values = separate["parameters"]
                shape = min(1.0, (values["Je"] / j) ** values["lambda"])
                assert value == pytest.approx(values["Swr"] + (1 - values["Swr"]) * shape)
        assert form["errors"]["rmse"] is not None and form["fitErrors"]["rmse"] is not None


def test_identical_samples_are_predicted_as_well_as_they_are_fitted():
    curve = lambda j: 0.1 + 0.9 * min(1, (0.2 / j) ** 0.8)
    rows = [
        (f"S{i}", j * 0.03 * sqrt(0.2 / 2e-13), curve(j), 0.2, 2e-13)
        for i in range(4)
        for j in (0.1, 0.15, 0.3, 0.8, 2, 6)
    ]
    form = run(table(rows, forms=["threshold"], lowerLimit=None, leaveOut="sample"))["prediction"]
    assert form["commonSteps"] == 24
    assert form["forms"][0]["errors"]["rmse"] == pytest.approx(0, abs=1e-5)


def test_a_whole_well_is_left_out():
    data = synthetic(leaveOut="well")
    names = list(dict.fromkeys(data["steps"]["sample"]))
    wells = {name: "A" if index < 3 else "B" for index, name in enumerate(names)}
    column = [wells[name] for name in data["steps"]["sample"]]
    calls = []
    result = run(
        {**data, "steps": {**data["steps"], "well": column}},
        lambda done, count: calls.append((done, count)),
    )
    assert result["prediction"]["groups"] == 2
    assert calls == [(1, 2), (2, 2)]
    # The answer for a well comes from the other well only.
    keep = [i for i, well in enumerate(column) if well == "B"]
    alone = run(
        synthetic(steps={key: [items[i] for i in keep] for key, items in data["steps"].items()})
    )
    low, high = alone["forms"][0]["range"]
    values = alone["forms"][0]["parameters"]
    for i, row in enumerate(result["rows"]):
        value = result["prediction"]["forms"][0]["predicted"][i]
        if column[row] == "A" and value is not None:
            j = result["J"][i]
            assert low * (1 - 1e-8) <= j <= high * (1 + 1e-8)
            shape = min(1.0, (values["Je"] / j) ** values["lambda"])
            assert value == pytest.approx(values["Swr"] + (1 - values["Swr"]) * shape)

    for change, message in (
        (None, "wells of the samples are not known"),
        ([None, *column[1:]], "have no well|several wells"),
        (["C", *column[1:]], "several wells|have no well"),
        (["A"] * len(column), "At least two"),
    ):
        steps_changed = {**data["steps"], **({} if change is None else {"well": change})}
        if change is not None and change[0] in (None, "C"):
            # The first step of the fixture has zero pressure and is not used.
            steps_changed["well"] = [column[0], change[0], *column[2:]]
        with pytest.raises(ValueError, match=message):
            run({**data, "steps": steps_changed})
    with pytest.raises(ValueError, match="Choose what is left out"):
        run({**data, "leaveOut": "field"})
    with pytest.raises(ValueError, match="At least two"):
        run(table(plain(), leaveOut="sample"))
