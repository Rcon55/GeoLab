import json
import re
from dataclasses import replace

import pytest

from geolab.dataset_profile import describe_release
from geolab.ingest.mesaverde_publication import release_sql
from geolab.ingest.mesaverde_release import (
    SOURCE,
    TARGET,
    ExpectedInput,
    ReleaseBuildError,
    build_release,
    main,
    snapshot_sha256,
)
from geolab.petrophysics.capillary_quality import audit_curves
from geolab.public_data import (
    PublicSnapshot,
    ReleaseMetadata,
    load_public_release,
    read_saved_snapshot,
    saved_snapshot,
)

PSI = 6894.757293168
PRESSURES = [2, 5, 10, 20, 50, 100]
DRAINED = [0.98, 0.9, 0.7, 0.5, 0.3, 0.2]
IMBIBED = [0.6, 0.5, 0.4, 0.33, 0.25, 0.2]
AMBIENT_TITLE = "Mercury Injection Capillary Pressure Analysis"
ID = {"dataset_id": SOURCE.dataset_id, "version": SOURCE.version}


def sample(name):
    return ID | {
        "sample_id": name, "original_sample_label": name, "well_id": None, "depth_m": None,
        "source_file_id": "summary", "source_locator": "Appendix 1!A10",
    }


def reading(experiment, series, row, value, cell, **extra):
    pressure = series == "pc"
    return ID | {
        "sample_id": experiment["sample_id"], "experiment_id": experiment["experiment_id"],
        "series_id": series, "step_id": str(row), "step_index": row, "replicate_index": 0,
        "property_code": "capillary_pressure" if pressure else "saturation",
        "value": value * PSI if pressure else value, "unit_code": "Pa" if pressure else "1",
        "original_value": str(value) if pressure else str(round(value * 100, 2)),
        "original_unit": "(psia)" if pressure else "(% pore vol)",
        "method_code": "micp", "phase": None if pressure else "unknown", "origin": "measured",
        "quality_flag": "unreviewed", "branch": "unknown", "cycle_index": None,
        "effective_condition_set_id": None, "processing_reference": "Note" if pressure else None,
        "source_file_id": experiment["source_file_id"], "source_locator": cell, **extra,
    }  # fmt: skip


def experiment(name, sample_id, file, locator, **notes):
    return ID | {
        "experiment_id": name, "sample_id": sample_id, "analysis_type": "micp",
        "protocol_reference": None, "source_file_id": file, "source_locator": locator,
        "description": json.dumps(notes),
    }


def detail(name, sample_id, sheet, kind="ambient", saturations=DRAINED, block=1, stress=None,
           label="ACME: W-1 - B001 - 100.0 ft (A)"):
    header = 14 + 43 * (block - 1)
    test = experiment(
        name, sample_id, "detail", f"{sheet}!A{header}:D{header}", reported_sample=label,
        condition_label=kind, block=block, reported_confining_pressure=stress, issues=[],
        candidate_key=None,
    )
    rows = []
    for i, (pressure, value) in enumerate(zip(PRESSURES, saturations, strict=True)):
        row = header + 1 + i
        rows.append(reading(test, "pc", row, pressure, f"{sheet}!A{row}"))
        if value is not None:
            rows.append(reading(test, "sat", row, value, f"{sheet}!D{row}"))
    return test, rows


def summary(name, sample_id, column, kind="ambient", saturations=DRAINED, linked=(),
            label="B001 -  100.0 ft (A)", **where):
    test = experiment(
        name, sample_id, "summary", f"Appendix 4!{column}21", label=label, condition_label=kind,
        detailed_experiments=list(linked),
    )
    rows = []
    for i, (pressure, value) in enumerate(zip(PRESSURES, saturations, strict=True)):
        rows.append(reading(test, "pc", 22 + i, pressure, f"Appendix 4!A{22 + i}", **where))
        rows.append(reading(test, "sat", 22 + i, value, f"Appendix 4!{column}{22 + i}", **where))
    return test, rows


def cyclic(sheet="#3_Drain-Imb_@_300", blocks=None, placeholder=False):
    blocks = blocks or [DRAINED, IMBIBED] * 3
    return [
        detail(f"d{i}", f"d{i}" if placeholder else "s3", sheet, "cyclic", values, i,
               label="ACME: W-3 - B003 - 300.0 ft (A)")
        for i, values in enumerate(blocks, 1)
    ]


def snapshot(*curves):
    scalar = ID | {
        "experiment_id": "10", "sample_id": "s1", "analysis_type": "reported_scalar",
        "protocol_reference": None, "description": None, "source_file_id": "summary",
        "source_locator": "Appendix 1!A10",
    }
    porosity = reading(scalar, "sat", 0, 0.1, "Appendix 1!M10") | {
        "series_id": "M", "property_code": "porosity", "method_code": "unknown", "phase": None,
    }
    experiments = [scalar, *(test for test, _ in curves)]
    metadata = ReleaseMetadata(SOURCE, *["text"] * 7)
    return PublicSnapshot(
        metadata,
        tuple(sample(name) for name in sorted({row["sample_id"] for row in experiments})),
        tuple(experiments),
        (porosity, *(row for _, rows in curves for row in rows)),
        (), (),
    )  # fmt: skip


def build(*curves):
    source = snapshot(*curves)
    return build_release(source, ExpectedInput(SOURCE, snapshot_sha256(source)))


def capillary(release):
    return {row["experiment_id"] for row in release.experiments if row["analysis_type"] == "micp"}


def notes(release, name):
    found = next(row for row in release.experiments if row["experiment_id"] == name)
    return json.loads(found["description"])


def test_same_input_gives_the_same_release_and_keeps_scalars():
    curves = [detail("d1", "s1", "#1_Amb_@_100"), summary("s1c", "s1", "F", linked=["d1"])]
    release, report = build(*curves)
    again, repeated = build(*reversed(curves))
    assert saved_snapshot(release) == saved_snapshot(again)
    assert report == repeated
    assert release.metadata.ref == TARGET
    porosity = [row for row in release.results if row["property_code"] == "porosity"]
    before = [row for row in snapshot(*curves).results if row["property_code"] == "porosity"]
    assert porosity == [row | {"version": TARGET.version} for row in before]


def test_other_input_is_refused(tmp_path, capsys):
    source = snapshot(detail("d1", "s1", "#1_Amb_@_100"))
    expected = ExpectedInput(SOURCE, snapshot_sha256(source))
    with pytest.raises(ReleaseBuildError, match="differs"):
        build_release(replace(source, results=source.results[1:]), expected)
    with pytest.raises(ReleaseBuildError, match="another release"):
        build_release(replace(source, metadata=replace(source.metadata, ref=TARGET)), expected)
    path = tmp_path / "source.json"
    path.write_text(json.dumps(saved_snapshot(source)), encoding="utf-8")
    assert main([str(path), "--out", str(tmp_path / "out")]) == 1
    assert "differs from the reviewed one" in capsys.readouterr().err
    assert not (tmp_path / "out").exists()


@pytest.mark.parametrize(
    ("linked", "label", "basis"),
    [
        (["d1"], "anything", "source_link"),
        ([], "B001 -  100.0 ft (A)", "label"),
        ([], "LB001 - 100.0 ft (A)", "depth_and_plug"),
    ],
)
def test_second_reading_is_replaced_by_the_detailed_curve(linked, label, basis):
    rounded = [value + 0.001 for value in DRAINED]
    release, report = build(
        detail("d1", "s1", "#1_Amb_@_100"),
        summary("x1", "x1", "F", saturations=rounded, linked=linked, label=label),
    )
    assert capillary(release) == {"d1"}
    assert [row["sample_id"] for row in release.samples] == ["s1"]
    assert notes(release, "d1")["second_readings"] == [{
        "experiment": "x1", "locator": "Appendix 4!F21", "label": label,
        "condition_label": "ambient", "matched_by": basis, "shared_steps": 6,
    }]
    assert report["secondReadings"] == {basis: 1}
    assert len(report["labelDifferences"]) == (basis == "depth_and_plug")


def test_conflicting_curve_stays_and_is_reported():
    release, report = build(
        detail("d1", "s1", "#1_Amb_@_100"),
        summary("x1", "s1", "F", saturations=[*DRAINED[:-1], 0.21], linked=["d1"]),
    )
    assert capillary(release) == {"d1", "x1"}
    [conflict] = report["unconfirmedSummaryCurves"]
    assert (conflict["experiment"], conflict["candidates"][0]["conflicts"]) == ("x1", 1)
    kept = [row for row in release.results if row["experiment_id"] == "x1"]
    assert len(kept) == 12
    assert {row["effective_condition_set_id"] for row in kept} == {"ambient"}


def test_equal_values_of_another_sample_are_not_merged():
    release, report = build(
        detail("d1", "s1", "#1_Amb_@_100"),
        summary("x1", "x1", "F", label="B009 - 900.0 ft (A)"),
    )
    assert capillary(release) == {"d1", "x1"}
    assert report["unconfirmedSummaryCurves"][0]["candidates"] == []


def test_test_type_difference_uses_the_detailed_record():
    release, report = build(
        detail("d1", "s1", "#1_C.S._@_100", "confined"), summary("x1", "x1", "F")
    )
    assert capillary(release) == {"d1"}
    assert notes(release, "d1")["second_readings"][0]["condition_label"] == "ambient"
    [difference] = report["testTypeDifferences"]
    assert (difference["summaryType"], difference["detailType"]) == ("ambient", "confined")


def test_two_sheets_with_one_curve_are_reported_and_told_apart_by_name():
    release, report = build(
        detail("d1", "s1", "#1_Amb_@_100", "confined"),
        detail("d2", "s1", "#1_C.S._@_100", "confined"),
        summary("x1", "s1", "F", "confined", linked=["d1", "d2"]),
    )
    assert capillary(release) == {"d1", "d2"}
    assert [r["experiment"] for r in notes(release, "d2")["second_readings"]] == ["x1"]
    assert report["ambiguousReadings"][0]["otherLocators"] == ["#1_Amb_@_100!A14:D14"]
    assert report["repeatedSheets"][0]["sheets"] == ["#1_Amb_@_100", "#1_C.S._@_100"]


def test_cyclic_sheet_becomes_one_test_in_running_order():
    curves = cyclic(placeholder=True)
    release, report = build(
        *curves,
        summary("x2", "x2", "H", "cyclic", IMBIBED, linked=["d2"], cycle_index=1,
                branch="imbibition"),
    )
    assert capillary(release) == {"d1"}
    assert {row["sample_id"] for row in release.samples} == {"d1", "s1"}
    assert report["mergedPlaceholderSamples"] == 5
    assert report["blockBoundaries"] == {"checked": 5, "exceptions": [
        {"sheet": "#3_Drain-Imb_@_300", "blocks": [2, 3], "reason": "saturation",
         "saturations": [0.6, 0.98]},
        {"sheet": "#3_Drain-Imb_@_300", "blocks": [4, 5], "reason": "saturation",
         "saturations": [0.6, 0.98]},
    ]}
    pressure = [row for row in release.results if row["property_code"] == "capillary_pressure"]
    assert [row["step_index"] for row in pressure] == list(range(36))
    assert [round(row["value"] / PSI) for row in pressure] == (PRESSURES + PRESSURES[::-1]) * 3
    segments = list(dict.fromkeys((row["cycle_index"], row["branch"]) for row in pressure))
    assert segments == [(c, b) for c in (1, 2, 3) for b in ("drainage", "imbibition")]
    # The source row survives in the step and the cell; the inference is stated on each row.
    turn, back = pressure[5], pressure[6]
    assert (turn["value"], turn["source_locator"]) == (back["value"], "#3_Drain-Imb_@_300!A20")
    assert (back["step_id"], back["source_locator"]) == ("63", "#3_Drain-Imb_@_300!A63")
    assert turn["processing_reference"] == "Note"
    assert back["processing_reference"].startswith("Note; Step order")
    described = notes(release, "d1")
    assert [block["experiment"] for block in described["blocks"]] == [f"d{i}" for i in range(1, 7)]
    assert described["second_readings"][0]["block"] == 2
    assert not [i for i in audit_curves(release.results)["issues"] if i["code"] == "stepOrder"]


def test_block_without_saturation_is_kept_and_reported():
    release, report = build(*cyclic(blocks=[DRAINED, IMBIBED] * 2 + [DRAINED, [None] * 6]))
    assert {"sheet": "#3_Drain-Imb_@_300", "blocks": [5, 6], "reason": "empty_block"} in (
        report["blockBoundaries"]["exceptions"]
    )
    assert len([r for r in release.results if r["property_code"] == "capillary_pressure"]) == 36


def test_incomplete_cyclic_sheet_is_refused():
    with pytest.raises(ReleaseBuildError, match="unexpected set of blocks"):
        build(*cyclic()[:5])


def test_reported_stress_is_structured_and_ambient_stays_without_a_number():
    text = "Net Confining Pressure = 4,000 psi (27.6 MPa)"
    release, _ = build(
        detail("d1", "s1", "#1_Amb_@_100"),
        detail("d2", "s1", "#1_C.S._@_100", "confined", IMBIBED, stress=text),
        detail("d3", "s1", "#2_C.S._@_200", "confined", DRAINED[::-1]),
    )
    [condition] = release.conditions
    assert condition["experiment_id"] == "d2"
    assert condition["value"] == pytest.approx(27.579029e6)
    assert [condition[name] for name in (
        "kind_code", "unit_code", "original_value", "original_unit", "source_locator",
        "description",
    )] == ["effective_stress", "Pa", "4,000", "psi", "#1_C.S._@_100!A6", text]
    sets = {row["experiment_id"]: row["effective_condition_set_id"] for row in release.results}
    assert sets == {"10": None, "d1": "ambient", "d2": "confined", "d3": "confined"}
    protocols = {row["experiment_id"]: row["protocol_reference"] for row in release.experiments}
    assert protocols["d1"] == AMBIENT_TITLE
    with pytest.raises(ReleaseBuildError, match="unsupported confining"):
        build(detail("d1", "s1", "#1_C.S._@_100", "confined", stress="4000 lbs"))


def test_result_replays_through_the_public_reader(tmp_path):
    release, _ = build(*cyclic(), detail("e1", "s1", "#1_Amb_@_100"))
    path = tmp_path / "release.json"
    path.write_text(json.dumps(saved_snapshot(release)), encoding="utf-8")
    assert load_public_release(TARGET, read_saved_snapshot(path)) == release
    assert describe_release(release)["counts"]["curves"] == 7


def test_publication_script_carries_decisions_but_not_measurements():
    source = snapshot(*cyclic(), summary("x9", "s1", "F", label="B009 - 900.0 ft (A)"))
    release, _ = build_release(source, ExpectedInput(SOURCE, snapshot_sha256(source)))
    sql = release_sql(source, release, describe_release(release), None)
    body = re.search(r"insert into release_decisions values \(\n'(.*)'::jsonb\);", sql)[1]
    decisions = json.loads(body.replace("''", "'"))
    curves = {curve["from"]: curve for curve in decisions["curves"]}
    assert set(curves) == {"d1", "d2", "d3", "d4", "d5", "d6", "x9"}
    assert (curves["d2"]["to"], curves["d2"]["cycle"], curves["d2"]["branch"]) == (
        "d1", 1, "imbibition",
    )
    assert curves["d2"]["steps"]["63"] == 6
    assert curves["x9"]["steps"]["22"] == 22
    assert "original_value" not in body
    assert sql.count("\ncommit;") == 1
