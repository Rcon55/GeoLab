import json
import random
from copy import deepcopy
from pathlib import Path

import pytest

from geolab.petrophysics.capillary_quality import RULES_VERSION, audit_curves, segment_key

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/s05_curves.json").read_text(encoding="utf-8")
)


def curve_rows(curve):
    curve = FIXTURE["defaults"] | curve
    rows = []
    for offset, (index, pressure, saturation) in enumerate(curve["points"]):
        for name, value, unit, column, condition in (
            ("capillary_pressure", pressure, "Pa", "P", "pressureCondition"),
            ("saturation", saturation, "1", "S", "saturationCondition"),
        ):
            if value is None:
                continue
            rows.append({
                "dataset_id": "s05", "version": "1", "sample_id": curve["sample"],
                "experiment_id": curve["experiment"], "branch": curve["branch"],
                "cycle_index": curve["cycle"], "replicate_index": curve["replicate"],
                "step_id": str(index), "step_index": index, "series_id": name,
                "property_code": name, "method_code": curve["method"], "value": value,
                "unit_code": unit, "quality_flag": "unreviewed",
                "pressure_convention": curve["convention"],
                "effective_condition_set_id": curve[condition],
                "source_locator": f"{column}{curve['firstRow'] + offset}",
            })
    return rows


def ladder(sample, experiment, saturations, **fields):
    points = [[i, 100 * (i + 1), s] for i, s in enumerate(saturations)]
    return curve_rows({"sample": sample, "experiment": experiment, "firstRow": 1,
                       "points": points, **fields})


def codes(rows):
    return [issue["code"] for issue in audit_curves(rows)["issues"]]


def test_fixture_matches_the_hand_written_report():
    rows = [row for curve in FIXTURE["curves"] for row in curve_rows(curve)]
    original = deepcopy(rows)
    report = audit_curves(rows)
    assert rows == original
    names = {segment_key(curve_rows(curve)[0]): curve["name"] for curve in FIXTURE["curves"]}
    expected = FIXTURE["expected"]
    assert report["rules"] == RULES_VERSION
    assert {name: report[name] for name in expected if name != "issues"} == {
        name: value for name, value in expected.items() if name != "issues"
    }
    assert [
        {"code": issue["code"], "severity": issue["severity"], "curve": names[issue["segment"]],
         "step": issue["step"], "cells": issue["sourceLocators"],
         "related": names.get(issue["related"]), "matched": issue["matched"]}
        for issue in report["issues"]
    ] == expected["issues"]


def test_issue_references_the_measurement_or_leaves_it_unknown():
    (pressure, saturation), = [ladder("a", "a", [1.2])]
    issue = audit_curves([pressure, saturation])["issues"][0]
    expected = (
        '["geolab-identity-v1","measurement","[\\"geolab-identity-v1\\",\\"release\\",'
        '\\"s05\\",\\"1\\"]","a","saturation","0","0"]'
    )
    assert issue["measurements"] == [expected]
    local = audit_curves([pressure, saturation | {"measurement_ref": "cell"}])["issues"][0]
    assert local["measurements"] == ["cell"]
    unknown = audit_curves([saturation | {"dataset_id": None}])["issues"][0]
    assert unknown["measurements"] == []


@pytest.mark.parametrize("field", ["experiment_id", "step_id"])
def test_missing_identity_is_reported_without_a_segment(field):
    report = audit_curves([ladder("a", "a", [0.5])[0] | {field: " "}])
    assert report["segments"] == 0
    assert (report["issues"][0]["code"], report["issues"][0]["segment"]) == (
        "missingIdentity", None)


@pytest.mark.parametrize("value", [None, True, "0.5", float("nan"), float("inf"), 10**400])
def test_non_numeric_values_are_invalid(value):
    pressure, saturation = ladder("a", "a", [0.5])
    assert codes([pressure, saturation | {"value": value}])[0] == "invalidValue"


def test_double_reading_boundaries():
    base = [0.9, 0.8, 0.7, 0.6, 0.5]
    first = ladder("a", "one", base)
    assert codes(first + ladder("a", "two", [0.9011, *base[1:]])) == ["doubleReading"]
    assert codes(first + ladder("a", "two", [0.9012, *base[1:]])) == []
    assert codes(ladder("a", "one", base[:4]) + ladder("a", "two", base[:4])) == []
    # Five steps whose saturation moves less than the tolerance are still one plateau.
    plateau = [0.9, 0.9002, 0.9004, 0.9006, 0.9008]
    assert codes(ladder("a", "one", plateau) + ladder("a", "two", plateau)) == []


def test_double_reading_stays_within_one_sample_release_and_meaning():
    base = [0.9, 0.8, 0.7, 0.6, 0.5]
    first, second = ladder("a", "one", base), ladder("a", "two", base)
    assert codes(first + ladder("b", "two", base)) == []
    assert codes(first + [row | {"version": "2"} for row in second]) == []
    assert codes(first + [row | {"phase": "water"} for row in second]) == []
    # A cycle recorded for only one of the curves does not rule the match out.
    assert codes(first + [row | {"cycle_index": 1} for row in second]) == ["doubleReading"]


def test_order_check_ignores_equal_pressures_and_reports_a_segment_once():
    def drainage(pressures):
        return curve_rows({"sample": "a", "experiment": "a", "branch": "drainage", "firstRow": 1,
                           "points": [[i, p, 0.5] for i, p in enumerate(pressures)]})

    assert codes(drainage([100, 100, 200])) == []
    assert codes(drainage([300, 200, 100])) == ["stepOrder"]


def test_row_order_does_not_change_the_findings():
    rows = [row for curve in FIXTURE["curves"] for row in curve_rows(curve)]
    shuffled = random.Random(5).sample(rows, len(rows))
    assert sorted(codes(rows)) == sorted(codes(shuffled))
