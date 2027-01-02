"""Version 2 projects. Studio writes them, so the file is built here from the shared fixture."""

import json
import math
from pathlib import Path

import duckdb
import pytest

from geolab.project_io import ProjectFormatError, RawRow, SessionReader, open_project
from geolab.project_io.contract import project_sql

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/local_project_v2.json").read_text(encoding="utf-8")
)
V2 = json.loads(project_sql("v2.json"))


def _write(path, fixture=FIXTURE, version=2):
    config = {"storage_compatibility_version": "v1.4.0"}
    with duckdb.connect(str(path), config=config) as db:
        db.execute(project_sql("v2.sql"))
        db.execute(
            "INSERT INTO studio_project VALUES (?, ?, ?, ?)",
            [V2["format"], version, json.dumps(V2["source"]), json.dumps(fixture["workspace"])],
        )

        def insert(table, rows):
            for row in rows:
                marks = ", ".join("?" * len(row))
                db.execute(f"INSERT INTO {table} VALUES ({marks})", row)

        insert(
            "project_sources",
            [
                [position, body["id"], body["kind"], json.dumps(body)]
                for position, body in enumerate(fixture["sources"])
            ],
        )
        insert(
            "project_objects",
            [
                [position, item["kind"], item["id"], json.dumps(item["body"])]
                for position, item in enumerate(fixture["objects"])
            ],
        )
        insert("project_rows", fixture["rows"])
        insert(
            "project_patches",
            [
                [*patch[:2], position, *patch[2:]]
                for position, patch in enumerate(fixture["patches"])
            ],
        )
        for source, position, samples in fixture["curves"]:
            # Two parts, as in a long log.
            parts = [samples[:2], samples[2:]]
            insert("project_curves", [[source, position, *part] for part in enumerate(parts)])
        insert("project_assignments", fixture["assignments"])
        db.execute("CHECKPOINT")


def _changed(change):
    fixture = json.loads(json.dumps(FIXTURE))
    change(fixture)
    return fixture


def test_read_tables_logs_and_objects(tmp_path):
    path = tmp_path / "session.geolab.duckdb"
    _write(path)
    with open_project(path) as project:
        assert isinstance(project, SessionReader)
        assert list(project.sources) == [source["id"] for source in FIXTURE["sources"]]
        rows = [row for batch in project.row_batches("core", 3) for row in batch]
        assert [[*row] for row in rows] == [row[1:] for row in FIXTURE["rows"] if row[0] == "core"]
        values = {
            (value.ordinal, value.field): (value.value, value.status)
            for batch in project.value_batches("core")
            for value in batch
        }
        assert values[1, 1] == (0.125, "valid")
        assert values[2, 1] == (0.0, "valid")
        assert values[2, 2] == (None, "invalid")
        assert values[3, 1] == (None, "missing")
        logs = project.logs("log:1")
        assert (logs.well, list(logs.depths_m)) == ("Well 1", [1000, 1000.5, 1001])
        assert logs.curves[0].values[0] == 12 and math.isnan(logs.curves[0].values[1])
        assert logs.curves[0].values[2] == 0
        assert logs.curves[1].shape == (2,)
        assert [item.kind for item in project.objects()][-1] == "model"
        with pytest.raises(ValueError):
            project.logs("core")


def test_corrections_keep_the_original_values(tmp_path):
    path = tmp_path / "session.geolab.duckdb"
    _write(path)
    with open_project(path) as project:
        history = project.history("core")
        assert [item["reason"] for item in history["operations"]] == ["Повторный замер", "Опечатка"]
        assert history["redo"] == [history["operations"][1]["id"]]
        [original], [corrected] = (
            list(project.row_batches("core", corrected=corrected)) for corrected in (False, True)
        )
        assert original[2] == RawRow(3, ["A-3", "", "3,2"])
        # The second correction was undone.
        assert corrected[2] == RawRow(3, ["A-3", "14,1", "3,2"])
        assert corrected[3] == original[3]
        [values] = project.value_batches("core", corrected=True)
        assert next(item.value for item in values if item[:2] == (3, 1)) == pytest.approx(0.141)
        assert project.history("curves")["operations"] == []


def test_own_quantities_are_read_without_a_set(tmp_path):
    source = Path(__file__).parent / "fixtures/project_dictionary.json"
    fixture = json.loads(source.read_text(encoding="utf-8"))

    def change(file):
        file["sources"][0]["columns"][1]["quantity"] = fixture["column"]
        file["sources"][3]["curves"][0]["quantity"] = fixture["curve"]
        file["objects"].append(fixture["object"])

    path = tmp_path / "own.geolab.duckdb"
    _write(path, _changed(change), 3)
    with open_project(path) as project:
        [values] = project.value_batches("core")
        assert next(item.value for item in values if item[:2] == (1, 1)) == 0.125
        names = project.own_quantities()
        assert names[fixture["column"]] == {"name": "Пористость по методике", "group": "rock"}
        assert len(names) == 2

    def repeat(file):
        change(file)
        file["objects"][-1]["body"]["quantities"] *= 2

    broken = tmp_path / "broken.geolab.duckdb"
    _write(broken, _changed(repeat), 3)
    with open_project(broken) as project, pytest.raises(ProjectFormatError):
        project.own_quantities()


def test_copy_keeps_objects_that_core_does_not_know(tmp_path):
    path, copy = tmp_path / "session.geolab.duckdb", tmp_path / "copy.geolab.duckdb"
    _write(path)
    with open_project(path) as project:
        objects = project.objects()
        project.export_copy(copy)
    with open_project(copy) as project:
        assert project.objects() == objects
        assert json.loads(project.workspace_payload) == FIXTURE["workspace"]


@pytest.mark.parametrize(
    "change",
    [
        lambda file: file["sources"].append(file["sources"][0]),
        lambda file: file["sources"][0]["columns"][1].update(unit="mD"),
        lambda file: file["sources"][0]["history"].update(current="gone"),
        lambda file: file["sources"][2].update(version=" "),
        lambda file: file["sources"][3].update(kind="map"),
        lambda file: file["sources"][0].pop("columns"),
    ],
)
def test_reject_damaged_sources(tmp_path, change):
    path = tmp_path / "damaged.geolab.duckdb"
    _write(path, _changed(change))
    with pytest.raises(ProjectFormatError), open_project(path):
        pass


def test_reject_a_curve_that_does_not_follow_depths(tmp_path):
    path = tmp_path / "damaged.geolab.duckdb"
    _write(path, _changed(lambda file: file["curves"][1][2].pop()))
    with open_project(path) as project, pytest.raises(ProjectFormatError):
        project.logs("log:1")


def _core_and_permeability(file):
    """Grain density in a table and permeability in a log, which version 2 does not know."""
    file["sources"][0]["columns"][1].update(quantity="grain_density_kg_m3", unit="g/cm³")
    file["sources"][3]["curves"][2].update(name="PERM", unit="MD")
    file["sources"][3]["curves"][2]["quantity"] = "absolute_permeability_m2"


def test_read_quantities_of_version_3(tmp_path):
    path = tmp_path / "core.geolab.duckdb"
    _write(path, _changed(_core_and_permeability), version=3)
    with open_project(path) as project:
        assert project.version == 3
        values = [value for batch in project.value_batches("core") for value in batch]
        cells = [row.cells for batch in project.row_batches("core") for row in batch]
        density = next(item for item in values if item.field == 1 and item.status == "valid")
        written = cells[density.ordinal - 1][1].replace(",", ".")
        assert density.value == pytest.approx(float(written) * 1000)
        assert project.sources["log:1"]["curves"][2]["quantity"] == "absolute_permeability_m2"


@pytest.mark.parametrize("unit", ["mm", "OHMM", ""])
def test_refuse_a_curve_with_a_foreign_unit(tmp_path, unit):
    path = tmp_path / "foreign.geolab.duckdb"

    def change(file):
        _core_and_permeability(file)
        file["sources"][3]["curves"][2]["unit"] = unit

    _write(path, _changed(change), version=3)
    with pytest.raises(ProjectFormatError, match="Unknown unit of a curve"), open_project(path):
        pass


def test_name_a_later_version(tmp_path):
    path = tmp_path / "later.geolab.duckdb"
    _write(path, version=4)
    with (
        pytest.raises(ProjectFormatError, match="Unsupported project version: 4"),
        open_project(path),
    ):
        pass
