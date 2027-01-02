import json
from dataclasses import asdict
from pathlib import Path

import pytest

from geolab.log_picking import (
    Bed,
    Boundary,
    Layers,
    PickingError,
    Tie,
    Top,
    add_boundary,
    add_tie,
    agreement,
    check_layers,
    check_parents,
    check_ties,
    check_tops,
    core_run,
    core_runs,
    early_tops,
    horizon_at,
    horizons,
    matched_depth,
    merge_boundary,
    move_boundary,
    move_tie,
    nested_horizons,
    remove_boundary,
    remove_tie,
    reversals,
    snap_depth,
    source_depth,
    stretches,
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


TIE_EDITS = {"add": add_tie, "move": move_tie, "remove": remove_tie}


def ties(items):
    return tuple(Tie(**item) for item in items)


@named(FIXTURE["matches"])
def test_matched_depths(case):
    given = ties(case["ties"])
    check_ties(given)
    for source, matched in zip(case["source"], case["matched"], strict=True):
        assert matched_depth(given, source) == pytest.approx(matched, abs=1e-9)
        assert source_depth(given, matched) == pytest.approx(source, abs=1e-9)


@named(FIXTURE["tieEdits"])
def test_tie_edits(case):
    before, (action, *values) = ties(case["ties"]), case["do"]
    values = [float("nan") if value is None else value for value in values]
    if "error" in case:
        with pytest.raises(PickingError) as error:
            TIE_EDITS[action](before, *values)
        assert str(error.value) == case["error"]
        return
    after = TIE_EDITS[action](before, *values)
    check_ties(after)
    assert json.loads(json.dumps([asdict(tie) for tie in after])) == case["result"]


@named(FIXTURE["brokenTies"])
def test_broken_ties_are_refused(case):
    with pytest.raises(PickingError) as error:
        check_ties(ties(case["ties"]))
    assert str(error.value) == case["error"]


@named(FIXTURE["stretches"])
def test_stretches(case):
    assert stretches(ties(case["ties"])) == pytest.approx(case["result"], abs=1e-9)


@named(FIXTURE["runs"])
def test_core_runs(case):
    assert list(core_runs(case["depths"], case["gap"])) == case["starts"]


def test_core_run_of_a_sample():
    case = FIXTURE["runPlaces"]
    for depth, number in case["places"]:
        assert core_run(case["starts"], depth) == number
    with pytest.raises(PickingError):
        core_runs([1, 2], 0)


@named(FIXTURE["agreements"])
def test_agreement(case):
    found = agreement(*[case[key] for key in ("depths", "values", "places", "others", "reach")])
    assert found.count == case["result"]["count"]
    wanted = case["result"]["r"]
    assert found.r is wanted if wanted is None else found.r == pytest.approx(wanted, abs=1e-12)


def tops(items):
    return [Top(**item) for item in items]


@named(FIXTURE["tops"])
def test_tops(case):
    marked, base = tops(case["tops"]), case["base"]
    check_tops(marked, base)
    found = [[item.unit, item.top, item.base] for item in horizons(marked, base)]
    assert found == case["horizons"]
    assert [list(pair) for pair in reversals(case["units"], marked)] == case["reversals"]
    for depth, unit in case["places"]:
        assert horizon_at(marked, depth, base) == unit


@named(FIXTURE["brokenTops"])
def test_broken_tops_are_refused(case):
    with pytest.raises(PickingError) as error:
        check_tops(tops(case["tops"]), case["base"])
    assert str(error.value) == case["error"]


@named(FIXTURE["nested"])
def test_nested_units(case):
    marked, parents = tops(case["tops"]), case["parents"]
    check_parents(case["units"], parents)
    found = nested_horizons(marked, case["base"], parents)
    assert [[item.unit, item.top, item.base, item.implied] for item in found] == case["horizons"]
    assert [list(pair) for pair in early_tops(marked, parents)] == case["early"]
    assert [list(pair) for pair in reversals(case["units"], marked, parents)] == case["reversals"]


@named(FIXTURE["brokenParents"])
def test_broken_parents_are_refused(case):
    with pytest.raises(PickingError) as error:
        check_parents(case["units"], case["parents"])
    assert str(error.value) == case["error"]
