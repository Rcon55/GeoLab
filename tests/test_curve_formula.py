import json
from dataclasses import astuple
from pathlib import Path

import pytest

from geolab.curve_formula import MESSAGES, calculate_curves, read_formula

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/curve_formula.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", FIXTURE["cases"].values(), ids=FIXTURE["cases"].keys())
def test_shared_cases(case):
    formula = read_formula(case["text"])
    assert [list(astuple(error)) for error in formula.errors] == case["errors"]
    if "names" in case:
        assert list(formula.inputs) == case["names"]
    results = calculate_curves(formula, case["inputs"], case["depths"])
    assert [(item.name, item.missing, item.failed) for item in results] == [
        (item["name"], item["missing"], item["failed"]) for item in case["results"]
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
