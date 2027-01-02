import json
from dataclasses import astuple
from pathlib import Path

import pytest

from geolab.curve_formula import MESSAGES, Beds, calculate_curves, read_formula
from geolab.petrophysics.log_porosity import density_porosity
from geolab.petrophysics.shale_volume import gamma_ray_index, shale_volume
from geolab.petrophysics.water_saturation import archie

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/curve_formula.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", FIXTURE["cases"].values(), ids=FIXTURE["cases"].keys())
def test_shared_cases(case):
    formula = read_formula(case["text"])
    assert [list(astuple(error)) for error in formula.errors] == case["errors"]
    if "names" in case:
        assert list(formula.inputs) == case["names"]
    beds = Beds(**case["beds"]) if "beds" in case else None
    results = calculate_curves(formula, case["inputs"], case["depths"], beds)
    assert [(item.name, item.missing, item.failed, item.outside) for item in results] == [
        (item["name"], item["missing"], item["failed"], item.get("outside", 0))
        for item in case["results"]
    ]
    for result, expected in zip(results, case["results"], strict=True):
        assert [value is None for value in result.values] == [
            value is None for value in expected["values"]
        ]
        for value, number in zip(result.values, expected["values"], strict=True):
            if value is not None:
                assert value == pytest.approx(number, rel=FIXTURE["tolerance"], abs=1e-15)


@pytest.mark.parametrize(
    ("text", "code"),
    [
        ("a = " + "(" * 101 + "1" + ")" * 101, "nesting"),
        ("a = " + "-" * 101 + "1", "nesting"),
        ("a = 1" + "^1" * 101, "nesting"),
        ("\n" * 200, "size"),
        ("#" * 20_001, "size"),
    ],
)
def test_limits(text, code):
    assert [error.code for error in read_formula(text).errors] == [code]


def test_long_sums_and_deep_brackets_work():
    for text, value in (("a = 1" + "+1" * 9000, 9001), ("a = " + "(" * 99 + "1" + ")" * 99, 1)):
        assert calculate_curves(read_formula(text), {}, [1.0])[0].values == [value]


def test_inputs_have_the_length_of_depths():
    with pytest.raises(ValueError, match="another number of depths"):
        calculate_curves(read_formula("a = x"), {"x": [1.0]}, [1.0, 2.0])


def test_messages_name_the_place():
    error = read_formula("a = sin(1)").errors[0]
    assert str(error) == "Line 1, column 5: There is no function sin."
    assert all(text.isascii() for text in MESSAGES.values())


def test_formulas_repeat_models_of_the_catalog():
    gamma, density, resistivity = [40.0, 75.0, 110.0], [2.3, 2.4, 2.5], [20.0, 5.0, 2.0]
    text = """
vsh = (GR - 30) / 90
stieber = vsh / (3 - 2 * vsh)
phi = (2.65 - RHOB) / (2.65 - 1.05)
sw = (0.62 * 0.05 / (phi^2.15 * RT))^(1 / 2)
"""
    inputs = {"GR": gamma, "RHOB": density, "RT": resistivity}
    found = {
        item.name: item.values for item in calculate_curves(read_formula(text), inputs, [1, 2, 3])
    }
    for row in range(3):
        index = gamma_ray_index(gamma[row], 30, 120)
        assert found["vsh"][row] == pytest.approx(shale_volume(index), rel=1e-12)
        assert found["stieber"][row] == pytest.approx(shale_volume(index, "stieber"), rel=1e-12)
        pores = density_porosity(density[row], 2.65, 1.05)
        assert found["phi"][row] == pytest.approx(pores, rel=1e-12)
        water = archie(resistivity[row], pores, 0.05, 0.62, 2.15)
        assert found["sw"][row] == pytest.approx(water, rel=1e-12)
