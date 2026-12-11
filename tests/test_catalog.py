import csv
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_catalog_metadata_only():
    entries = json.loads((ROOT / "datasets/catalog.json").read_text())
    assert len({e["id"] for e in entries}) == len(entries)
    for entry in entries:
        assert entry["url"].startswith("https://")
        assert entry["measurements"]
        assert not entry["downloaded"]
        assert not entry["redistributionApproved"]
        if entry["review"] == "record-license-confirmed":
            assert entry["license"] and entry["licenseEvidence"]


def test_synthetic_capillary_fixture():
    path = ROOT / "datasets/synthetic/capillary_points.csv"
    with path.open() as stream:
        rows = list(csv.DictReader(stream))
    assert rows
    assert len({(r["experiment_id"], r["point_index"]) for r in rows}) == len(rows)
    assert all(0 <= float(r["saturation_fraction"]) <= 1 for r in rows)
    assert all(r["origin"] == "synthetic" for r in rows)
