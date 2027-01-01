import json
from dataclasses import asdict
from pathlib import Path

import pytest

from geolab.log_picking import (
    Bed,
    Boundary,
    Layers,
    PickingError,
    add_boundary,
    check_layers,
    merge_boundary,
    move_boundary,
    remove_boundary,
    snap_depth,
    take_reading,
)

FIXTURE = json.loads((Path(__file__).parent / "fixtures/log_picking.json").read_text())
EDITS = {
    "add": add_boundary,
    "move": move_boundary,
    "remove": remove_boundary,
    "merge": merge_boundary,
}


def named(cases):
    return pytest.mark.parametrize("case", cases, ids=lambda case: case["name"])


def layers(data):
    return Layers(
        tuple(Boundary(**item) for item in data["boundaries"]),
        tuple(Bed(**item) for item in data["beds"]),
    )


@named(FIXTURE["edits"])
def test_edit(case):
    before, (action, *arguments) = layers(case["layers"]), case["do"]
    check_layers(before)
    if "error" in case:
        with pytest.raises(PickingError) as error:
            EDITS[action](before, *arguments)
        assert str(error.value) == case["error"]
        return
    after = EDITS[action](before, *arguments)
    check_layers(after)
    assert json.loads(json.dumps(asdict(after))) == case["result"]


@named(FIXTURE["checks"])
def test_broken_layers_are_refused(case):
    with pytest.raises(PickingError) as error:
        check_layers(layers(case["layers"]))
    assert str(error.value) == case["error"]


@named(FIXTURE["snaps"])
def test_snap(case):
    arguments = [case[key] for key in ("depths", "values", "depth", "reach", "logarithmic")]
    assert snap_depth(*arguments) == pytest.approx(case["result"], abs=1e-9)


@named(FIXTURE["readings"])
def test_reading(case):
    keys = ("depths", "values", "top", "base", "inset", "method")
    found, wanted = asdict(take_reading(*[case[key] for key in keys])), dict(case["result"])
    value, number = found.pop("value"), wanted.pop("value")
    assert found == wanted
    assert value is number if number is None else value == pytest.approx(number, rel=1e-12)


@pytest.mark.parametrize(
    "top, base, inset, method", [(2, 1, 0, "mean"), (1, 2, -1, "mean"), (1, 2, 0, "mode")]
)
def test_wrong_reading_is_refused(top, base, inset, method):
    with pytest.raises(PickingError):
        take_reading([1.5], [1], top, base, inset, method)
