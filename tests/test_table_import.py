import base64
import json
from pathlib import Path

import pytest

from geolab.table_import import _DICTIONARY, recognize_table, suggest_quantity
from geolab.units import v1_unit_factor

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/table_import.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", FIXTURE["tables"], ids=lambda case: case["name"])
def test_recognizes_shared_tables(case):
    result = recognize_table(base64.b64decode(case["base64"]), case.get("choice"))
    result["delimiters"] = [reading["delimiter"] for reading in result["readings"]]
    assert {key: result[key] for key in case["expect"]} == case["expect"]


@pytest.mark.parametrize("case", FIXTURE["headers"], ids=lambda case: case["header"] or "empty")
def test_suggests_shared_headers(case):
    assert suggest_quantity(case["header"]) == case["expect"]


def test_dictionary_uses_known_units_and_unique_names():
    names = []
    for quantity, entry in _DICTIONARY["quantities"].items():
        names += entry["names"] + entry["symbols"]
        assert all(v1_unit_factor(quantity, unit) > 0 for unit in entry["units"])
    assert len(names) == len(set(names))


def test_limits():
    header = ";".join(f"c{i}" for i in range(201))
    assert recognize_table(f"{header}\n1".encode())["problem"]["code"] == "columns"
    rows = "a;b\n" + "1;2\n" * 50_001
    assert recognize_table(rows.encode())["problem"]["code"] == "rows"
