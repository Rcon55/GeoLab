import json
from pathlib import Path

import duckdb
import pytest

from geolab.project_io import Observation, ProjectFormatError, RawRow, open_project, write_project

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/local_project_v1.json").read_text(encoding="utf-8")
)


def _write_fixture(path):
    write_project(
        path,
        FIXTURE["source"],
        (RawRow(*row) for row in FIXTURE["rows"]),
        observations=(Observation(*row) for row in FIXTURE["observations"]),
    )


def test_write_read_and_export_with_stable_source_ids(tmp_path):
    path = tmp_path / "original.geolab.duckdb"
    copy = tmp_path / "copied.geolab.duckdb"
    _write_fixture(path)
    payload = '{ "panels" : [], "unknownToResearch" : {"版本": 2} }'
    with duckdb.connect(str(path)) as db:
        db.execute("UPDATE studio_project SET workspace = ?", [payload])
        db.execute("CHECKPOINT")

    with open_project(path) as project:
        assert project.source == FIXTURE["source"]
        assert project.row_reference(11) != project.row_reference(29)
        original_reference = project.measurement_reference(11, 0)
        batches = list(project.row_batches(2))
        assert [[row.ordinal for row in batch] for batch in batches] == [[11, 17], [23, 29]]
        assert [list(row) for batch in batches for row in batch] == FIXTURE["rows"]
        assert [list(value) for batch in project.value_batches(1) for value in batch] == FIXTURE[
            "values"
        ]
        assert [list(row) for batch in project.observation_batches(1) for row in batch] == FIXTURE[
            "observations"
        ]
        assert project.workspace_payload == payload
        project.export_copy(copy)
        with pytest.raises(FileExistsError):
            project.export_copy(copy)

    with open_project(copy) as project:
        assert project.workspace_payload == payload
        assert project.source == FIXTURE["source"]
        assert project.measurement_reference(11, 0) == original_reference


def test_public_project_preserves_only_the_exact_reference(tmp_path):
    path = tmp_path / "public.geolab.duckdb"
    write_project(path, FIXTURE["public"])
    with open_project(path) as project:
        assert project.source == FIXTURE["public"]
        assert list(project.row_batches()) == []
        assert json.loads(project.workspace_payload) == {
            "panels": [],
            "active": None,
            "height": None,
        }
    with pytest.raises(ProjectFormatError, match="only its release reference"):
        write_project(tmp_path / "invalid.duckdb", FIXTURE["public"], [RawRow(1, ["5"])])


def test_invalid_versions_and_shape_fail_without_changing_input(tmp_path):
    path = tmp_path / "future.geolab.duckdb"
    _write_fixture(path)
    with duckdb.connect(str(path)) as db:
        db.execute("UPDATE studio_project SET version = 3")
    with (
        pytest.raises(ProjectFormatError, match="Unsupported project version: 3"),
        open_project(path),
    ):
        pass
    with duckdb.connect(str(path)) as db:
        db.execute("UPDATE studio_project SET version = 1")
        db.execute("DROP TABLE studio_values")
    with pytest.raises(ProjectFormatError, match="schema"), open_project(path):
        pass


def test_invalid_metadata_is_rejected_and_failed_write_keeps_destination(tmp_path):
    path = tmp_path / "original.geolab.duckdb"
    _write_fixture(path)
    original = path.read_bytes()
    with pytest.raises(ProjectFormatError, match="increasing ordinals"):
        write_project(
            path,
            FIXTURE["source"],
            [RawRow(2, ["0", "0", "0"]), RawRow(2, ["1", "1", "1"])],
            overwrite=True,
        )
    assert path.read_bytes() == original
    assert list(tmp_path.iterdir()) == [path]
    with pytest.raises(ProjectFormatError, match="missing source row"):
        write_project(
            path,
            FIXTURE["source"],
            [RawRow(17, ["0", "0", "0"])],
            observations=[Observation(*FIXTURE["observations"][0])],
            overwrite=True,
        )
    with pytest.raises(ProjectFormatError, match="Unknown analytical field unit"):
        write_project(
            path,
            {
                **FIXTURE["source"],
                "columns": [
                    {
                        "name": "Pressure",
                        "reportedUnit": "unknown",
                        "mapping": {
                            "quantity": "pressure_pa",
                            "inputUnit": "unknown",
                            "analysisUnit": "Pa",
                        },
                    }
                ],
            },
            overwrite=True,
        )
    assert path.read_bytes() == original
    assert list(tmp_path.iterdir()) == [path]


def test_failed_stream_copy_keeps_destination(tmp_path, monkeypatch):
    path = tmp_path / "original.duckdb"
    copy = tmp_path / "copy.duckdb"
    _write_fixture(path)
    write_project(copy, FIXTURE["public"])
    original = copy.read_bytes()

    def fail(source, target, length):
        assert length == 8 * 1024**2
        target.write(source.read(16))
        raise OSError("simulated filesystem failure")

    monkeypatch.setattr("geolab.project_io.records.shutil.copyfileobj", fail)
    with open_project(path) as project, pytest.raises(OSError, match="filesystem failure"):
        project.export_copy(copy, overwrite=True)
    assert copy.read_bytes() == original
    assert set(tmp_path.iterdir()) == {path, copy}
