import json
from dataclasses import replace
from pathlib import Path

import pytest

from geolab.petrophysics.capillary import (
    Input,
    LocalColumn,
    Segment,
    adapt_local,
    adapt_release,
    assemble_curves,
)
from geolab.units import capillary_factor

FIXTURE = Path(__file__).resolve().parents[1] / "datasets/fixtures/synthetic-capillary-curves.json"
SEGMENT = Segment("local-file", "1", "sample-a", "experiment-a", "drainage", 1)
PRESSURE = LocalColumn("pressure", "kPa", "pc", pressure_convention="P_hc - P_w", method="micp")
SATURATION = LocalColumn("sat", "%", "sat", method="micp")


@pytest.mark.parametrize(
    ("quantity", "unit", "expected"),
    [
        ("capillary_pressure", "Pa", 1.0),
        ("capillary_pressure", "kPa", 1000.0),
        ("capillary_pressure", "MPa", 1e6),
        ("capillary_pressure", "bar", 1e5),
        ("saturation", "1", 1.0),
        ("saturation", "%", 0.01),
        ("capillary_pressure", "atm", 101325.0),
        ("capillary_pressure", "at", 98066.5),
        ("capillary_pressure", "psi", 6894.757),
        ("capillary_pressure", "psig", None),
        ("capillary_pressure", "mpa", None),
        ("capillary_pressure", None, None),
        ("capillary_pressure", "%", None),
        ("saturation", "percent", None),
        ("saturation", "Pa", None),
    ],
)
def test_capillary_factor_requires_a_supported_explicit_unit(quantity, unit, expected):
    assert capillary_factor(quantity, unit) == expected


def test_release_unit_diagnostic_keeps_original_provenance():
    fixture = json.loads(FIXTURE.read_text())
    pressure = next(
        row for row in fixture["releaseRows"] if row["property_code"] == "capillary_pressure"
    )
    reported = dict(pressure, value=2, unit_code="psig", original_value=2, original_unit="psig")
    (observation,) = adapt_release([reported]).observations
    assert observation.value is None
    assert observation.reason == "unsupported_unit"
    assert (observation.original_value, observation.original_unit) == (2, "psig")
    assert observation.locator == pressure["source_locator"]


def test_local_mapping_preserves_provenance_and_matches_normalized_release():
    fixture = json.loads(FIXTURE.read_text())
    release = adapt_release(fixture["releaseRows"])
    valid = [row for row in release.observations if row.step in ("t0", "t2")]
    rows = [
        {
            "step_id": "t0",
            "step_index": 0,
            "pressure": 0,
            "sat": 100,
            "quality_flag": "accepted",
            "effective_condition_set_id": "c",
            "source_locator": "sheet:2",
        },
        {
            "step_id": "t2",
            "step_index": 2,
            "pressure": 1.5,
            "sat": 80,
            "quality_flag": "unreviewed",
            "effective_condition_set_id": "c",
            "source_locator": "sheet:4",
        },
    ]
    local = adapt_local(rows, SEGMENT, pressure=PRESSURE, saturation=SATURATION)
    release_subset = Input(tuple(valid), ())

    def values(source):
        (curve,) = assemble_curves(source).curves
        return [
            (step.step, step.index, step.pressure.value, step.saturation.value)
            for step in curve.steps
        ]

    assert values(local) == values(release_subset) == [("t0", 0, 0, 1), ("t2", 2, 1500, 0.8)]
    pressure, saturation = local.observations[2:]
    assert pressure.segment == SEGMENT
    assert (pressure.value, pressure.unit) == (1500, "Pa")
    assert (pressure.original_value, pressure.original_unit) == (1.5, "kPa")
    assert pressure.locator == "sheet:4"
    assert pressure.pressure_convention == "P_hc - P_w"
    assert saturation.phase is saturation.basis is None
    signed = adapt_local(
        [dict(rows[0], pressure=-1)], SEGMENT, pressure=PRESSURE, saturation=SATURATION
    )
    assert signed.observations[0].value == -1000


def test_unsupported_local_units_fail_without_inference_or_mutation():
    rows = [{"step_id": "t0", "step_index": 0, "pressure": 1.5, "sat": 80}]
    original = [row.copy() for row in rows]
    result = adapt_local(
        rows, SEGMENT, pressure=replace(PRESSURE, unit=None), saturation=SATURATION
    )
    assert not result.observations
    (diagnostic,) = result.diagnostics
    assert (diagnostic.code, diagnostic.series) == ("unsupported_unit", ("pc",))
    assert rows == original


def test_core_assembly_matches_studio_baseline_and_reports_scientific_quality():
    fixture = json.loads(FIXTURE.read_text())
    mapped = adapt_release(fixture["releaseRows"])
    result = assemble_curves(mapped)
    (curve,) = result.curves
    segment = curve.segment
    assert {
        "dataset": segment.dataset,
        "version": segment.version,
        "sample": segment.sample,
        "experiment": segment.experiment,
        "branch": segment.branch,
        "cycle": segment.cycle,
        "replicate": segment.replicate,
        "pressureSeries": curve.pressure_series,
        "saturationSeries": curve.saturation_series,
        "steps": [
            [
                step.index,
                step.pressure.value if step.pressure else None,
                step.saturation.value if step.saturation else None,
                step.reason,
            ]
            for step in curve.steps
        ],
    } == fixture["expected"]
    assert result == assemble_curves(Input(tuple(reversed(mapped.observations)), ()))
    assert assemble_curves(mapped, accepted_only=True).curves[0].steps[2].reason == (
        "quality_excluded"
    )
    assert {item.code for item in result.diagnostics} == {
        "missing_axis",
        "quality_excluded",
        "condition_mismatch",
        "saturation_range",
    }
    diagnostic = next(item for item in result.diagnostics if item.code == "saturation_range")
    assert (diagnostic.step, diagnostic.locators) == ("t5", ("sheet:7:1", "sheet:7:2"))


def test_segments_keep_releases_branches_cycles_and_replicates_separate():
    fixture = json.loads(FIXTURE.read_text())
    pair = [row for row in fixture["releaseRows"] if row["step_id"] == "t0"]
    rows = [
        *pair,
        *(dict(row, version="2") for row in pair),
        *(dict(row, branch="imbibition") for row in pair),
        *(dict(row, cycle_index=2) for row in pair),
        *(dict(row, replicate_index=1) for row in pair),
    ]
    # A pressure in one release and a saturation in another are two incomplete steps.
    rows.extend(
        dict(
            row,
            step_id="t1",
            step_index=1,
            version="1" if row["property_code"] == "saturation" else "2",
        )
        for row in pair
    )
    result = assemble_curves(adapt_release(rows))
    assert not result.curves
    assert sum(item.code == "insufficient_pairs" for item in result.diagnostics) == 5
    assert sum(item.code == "missing_axis" for item in result.diagnostics) == 2


def test_ambiguous_series_require_explicit_choice_and_duplicate_steps_are_gaps():
    fixture = json.loads(FIXTURE.read_text())
    mapped = adapt_release(row for row in fixture["releaseRows"] if row["step_id"] in ("t0", "t2"))
    original = mapped.observations
    pressure = next(row for row in original if row.quantity == "capillary_pressure")
    ambiguous = Input((*original, replace(pressure, series="other-pc")), ())
    result = assemble_curves(ambiguous)
    assert not result.curves
    assert result.diagnostics[0].code == "ambiguous_series"

    chosen = assemble_curves(ambiguous, selected_series={pressure.segment: ("pc", "sat")})
    assert chosen.curves == assemble_curves(mapped).curves

    duplicate = assemble_curves(Input((*original, pressure), ()))
    assert not duplicate.curves
    assert any(item.code == "ambiguous_step" for item in duplicate.diagnostics)

    duplicate_index = assemble_curves(Input((*original, replace(pressure, step="new-step")), ()))
    assert not duplicate_index.curves
    assert any(item.code == "ambiguous_step" for item in duplicate_index.diagnostics)
