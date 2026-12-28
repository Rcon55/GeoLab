import json
import re
from pathlib import Path

import pytest

from geolab.dataset_profile import (
    TYPE_OF,
    ProfileError,
    describe_release,
    main,
    publication_sql,
    read_card,
)
from geolab.public_data import PublicSnapshot, ReleaseMetadata, ReleaseRef

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "datasets/fixtures/synthetic-public-release.json"
CARD = ROOT / "datasets/cards/synthetic-release/1.json"
REF = ReleaseRef("fixture", "1")


def measurement(sample, value, prop="porosity", **extra):
    experiment = extra.pop("experiment_id", f"{sample}-{prop}")
    return {
        "sample_id": sample,
        "experiment_id": experiment,
        "series_id": prop,
        "step_id": "0",
        "replicate_index": 0,
        "property_code": prop,
        "unit_code": "1",
        "method_code": "helium_expansion",
        "origin": "measured",
        "quality_flag": "accepted",
        "branch": "unknown",
        "value": value,
        **extra,
    }


def describe(results, samples=None, conditions=()):
    samples = samples or [{"sample_id": name} for name in {row["sample_id"] for row in results}]
    metadata = ReleaseMetadata(REF, *["text"] * 7)
    experiments = tuple({"experiment_id": key} for key in {r["experiment_id"] for r in results})
    return describe_release(
        PublicSnapshot(metadata, tuple(samples), experiments, tuple(results), tuple(conditions), ())
    )


def test_every_database_property_has_a_type():
    migration = (ROOT / "database/migrations/002_observations.sql").read_text()
    block = migration.split("insert into geolab.property_kinds values")[1].split(";")[0]
    codes = set(re.findall(r"^ \('(\w+)'", block, re.MULTILINE))
    assert len(codes) == 17
    # The hosted Mesaverde release also uses this code, which migration 002 does not create.
    assert codes | {"klinkenberg_b"} == set(TYPE_OF)


def test_methods_stay_separate():
    rows = [
        measurement("a", value, "absolute_permeability", method_code=method, experiment_id=method)
        for method, value in (("gas_steady_state", 2e-15), ("klinkenberg_extrapolation", 1e-15))
    ]
    groups = describe(rows)["groups"]
    assert [(g["method"], g["spread"]["max"]) for g in groups] == [
        ("gas_steady_state", 2e-15),
        ("klinkenberg_extrapolation", 1e-15),
    ]


def test_percentiles_repeats_and_small_groups():
    values = [0.12, 0.04, 0.08, 0.06, 0.10]
    rows = [measurement("a", value, replicate_index=i) for i, value in enumerate(values)]
    (group,) = describe(rows)["groups"]
    assert group["shape"] == "scalar"
    assert (group["counts"]["samples"], group["counts"]["values"]) == (1, 5)
    assert group["spread"] == pytest.approx(
        {"min": 0.04, "p10": 0.048, "p25": 0.06, "p50": 0.08, "p75": 0.1, "p90": 0.112, "max": 0.12}
    )
    (small,) = describe(rows[:3])["groups"]
    assert small["spread"] == {"min": 0.04, "max": 0.12}


def test_excluded_quality_is_counted_but_not_summarized():
    rows = [measurement(name, 0.1) for name in "abcd"]
    rows.append(measurement("e", 0.9, quality_flag="suspect"))
    profile = describe(rows)
    (group,) = profile["groups"]
    assert (group["counts"]["values"], group["counts"]["excluded"]) == (4, 1)
    assert group["spread"]["max"] == 0.1
    assert (profile["counts"]["values"], profile["counts"]["excluded"]) == (5, 1)

    (rejected,) = describe([measurement("a", 0.1, quality_flag="rejected")])["groups"]
    assert rejected["spread"] is None
    assert rejected["counts"]["samples"] == 0


def test_saturation_follows_the_other_axis_and_keeps_unknown_phase():
    rows = [
        measurement("a", value, prop, step_id=str(step), experiment_id="run", method_code="micp")
        for step in range(3)
        for prop, value in (("capillary_pressure", step * 1000), ("saturation", 1 - step / 10))
    ]
    profile = describe(rows)
    assert {(g["type"], g["shape"], g["phase"]) for g in profile["groups"]} == {
        ("capillary_pressure", "curve", None)
    }
    pressure = next(g for g in profile["groups"] if g["property"] == "capillary_pressure")
    assert pressure["spread"] == {"min": 0, "max": 2000, "nonPositive": 1, "pointsPerCurve": 3}
    # Pressure and saturation are two axes of one curve.
    assert (pressure["counts"]["curves"], profile["counts"]["curves"]) == (1, 1)
    (alone,) = describe([measurement("a", 0.4, "saturation")])["groups"]
    assert (alone["type"], alone["shape"]) == ("saturation", "scalar")


def test_context_conditions_and_coverage_report_what_is_missing():
    samples = [
        {"sample_id": "a", "well_id": "W1", "lithology": "sandstone", "depth_m": 100.0},
        {"sample_id": "b", "well_id": None, "lithology": None, "depth_m": None},
    ]
    rows = [
        measurement("a", 0.1, effective_condition_set_id="c"),
        measurement("b", 0.2),
        measurement("a", 1e-15, "absolute_permeability"),
    ]
    stress = {
        "experiment_id": "a-porosity",
        "condition_set_id": "c",
        "kind_code": "confining_pressure",
        "unit_code": "Pa",
        "pressure_reference": "gauge",
        "value": 5e6,
    }
    profile = describe(rows, samples, [stress])
    assert profile["counts"]["wells"] == 1
    assert profile["context"]["missing"] == {"well": 1, "depth": 1, "lithology": 1}
    assert profile["context"]["depth"][0]["reference"] is None
    porosity = next(g for g in profile["groups"] if g["property"] == "porosity")
    assert (porosity["counts"]["samples"], porosity["counts"]["wells"]) == (2, 1)
    (condition,) = porosity["conditions"]
    assert (condition["min"], condition["missing"]) == (5e6, 1)
    assert profile["coverage"] == [
        {"properties": ["absolute_permeability", "porosity"], "samples": 1}
    ]


@pytest.mark.parametrize(
    ("row", "message"),
    [
        (measurement("a", 1, "gamma_ray"), "gamma_ray"),
        (measurement("a", None), "finite"),
    ],
)
def test_undescribable_measurements_stop_the_calculation(row, message):
    with pytest.raises(ProfileError, match=message):
        describe([row])


def test_command_is_repeatable_and_keeps_out_of_range_values(tmp_path):
    outputs = [tmp_path / "first.json", tmp_path / "second.json"]
    for path in outputs:
        arguments = ["synthetic-release", "1", "--snapshot", str(FIXTURE), "--card", str(CARD)]
        assert main([*arguments, "--out", str(path)]) == 0
    assert outputs[0].read_bytes() == outputs[1].read_bytes()
    result = json.loads(outputs[0].read_text(encoding="utf-8"))
    # Studio reads the same file in apps/web/tests/datasetProfile.test.mjs.
    shared = ROOT / "tests/fixtures/dataset_profile.json"
    assert result == json.loads(shared.read_text(encoding="utf-8"))
    assert result["profile"]["sections"]["results"] == 11
    saturation = next(g for g in result["profile"]["groups"] if g["property"] == "saturation")
    assert saturation["spread"]["max"] == 1.05
    assert (saturation["counts"]["values"], saturation["counts"]["excluded"]) == (5, 1)
    assert result["card"]["summary"]["ru"]


def test_card_rejects_quantities_missing_english_and_other_releases():
    card = json.loads(CARD.read_text(encoding="utf-8"))
    ref = ReleaseRef("synthetic-release", "1")
    assert read_card(card, ref) == card
    for broken in (
        card | {"samples": 10},
        card | {"summary": {"ru": "Только русский"}},
        card | {"report": "http://example.org"},
        card | {"region": {"en": " "}},
    ):
        with pytest.raises(ProfileError):
            read_card(broken, ref)
    with pytest.raises(ProfileError):
        read_card(card, ReleaseRef("synthetic-release", "2"))


def test_publication_sql_escapes_text():
    sql = publication_sql(describe([measurement("a", 0.1)]), {"summary": {"en": "Well's core"}})
    assert "Well''s core" in sql
    assert sql.startswith("begin;") and sql.rstrip().endswith("commit;")


@pytest.mark.parametrize("path", sorted(ROOT.glob("datasets/cards/*/*.json")), ids=str)
def test_committed_cards_are_valid(path):
    ref = ReleaseRef(path.parent.name, path.stem)
    assert read_card(json.loads(path.read_text(encoding="utf-8")), ref)
