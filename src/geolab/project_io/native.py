"""DuckDB adapter for local files and notebook-sized batches."""

import json
import os
import shutil
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from importlib import import_module
from itertools import islice
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal, NamedTuple

from geolab.identity import (
    field_ref,
    local_measurement_ref,
    local_source_ref,
    release_source_ref,
    row_ref,
)

from .contract import V1, ProjectFormatError, ProjectSource, project_sql, read_source, unit_factor

_FILE_CHUNK_BYTES = 8 * 1024 * 1024
_INSERT_ROWS = 1024
_MAX_BIGINT = 2**63 - 1


class RawRow(NamedTuple):
    ordinal: int
    cells: list[str]


class AnalyticalValue(NamedTuple):
    ordinal: int
    field: int
    value: float | None
    status: Literal["valid", "missing", "invalid"]


class Observation(NamedTuple):
    ordinal: int
    experiment: str
    series: str
    method: str
    branch: str
    step: int
    conditions: str
    replicate: str


def _connect(path: Path, *, read_only: bool):
    try:
        duckdb = import_module("duckdb")
    except ModuleNotFoundError as error:
        if error.name != "duckdb":
            raise
        raise RuntimeError("Install geolab-core[project-io] to read and write projects.") from error
    config = {
        "enable_external_access": "false",
        "autoinstall_known_extensions": "false",
        "autoload_known_extensions": "false",
        "threads": "1",
        "memory_limit": "512 MiB",
    }
    if not read_only:
        config.update(
            {"storage_compatibility_version": "v1.4.0", "preserve_insertion_order": "false"}
        )
    return duckdb.connect(str(path), read_only=read_only, config=config)


@contextmanager
def _staged_output(path: str | Path, *, overwrite: bool) -> Iterator[Path]:
    target = Path(path).absolute()
    if not overwrite and (target.exists() or target.is_symlink()):
        raise FileExistsError(target)
    with TemporaryDirectory(prefix=".geolab-project-", dir=target.parent) as directory:
        stage = Path(directory) / "project.duckdb"
        yield stage
        if overwrite:
            os.replace(stage, target)
        else:
            # Link to the finished file without replacing a concurrently created destination.
            os.link(stage, target)


def _batch_size(size: int) -> int:
    if type(size) is not int or not 1 <= size <= 65_536:
        raise ValueError("Project batch size must be between 1 and 65536.")
    return size


class ProjectReader:
    """Read-only project handle. Obtain it with open_project()."""

    def __init__(self, path: Path, db):
        self._path = path
        self._db = db
        shapes = dict(db.execute(project_sql("v1-shapes.sql")).fetchall())
        if shapes.get("studio_project") != V1["tables"]["studio_project"]:
            raise ProjectFormatError("This file is not a GeoLab project.")
        header = db.execute(
            "SELECT CASE WHEN length(format) <= 64 THEN format END, version "
            "FROM studio_project LIMIT 2"
        ).fetchall()
        if len(header) != 1 or header[0][0] != V1["format"]:
            raise ProjectFormatError("This file is not a GeoLab project.")
        self.version = header[0][1]
        if self.version != V1["version"]:
            raise ProjectFormatError(f"Unsupported project version: {self.version}")
        if shapes != V1["tables"]:
            raise ProjectFormatError("Invalid GeoLab project schema.")
        size = V1["maxMetadataChars"]
        metadata = db.execute(
            "SELECT source, workspace FROM studio_project WHERE length(source) <= ? "
            "AND length(workspace) <= ?",
            [size, size],
        ).fetchone()
        if metadata is None:
            raise ProjectFormatError("Invalid project metadata.")
        try:
            self.source = read_source(json.loads(metadata[0]))
        except (json.JSONDecodeError, RecursionError) as error:
            raise ProjectFormatError("Invalid project source metadata.") from error
        self.workspace_payload: str = metadata[1]

    @property
    def source_revision(self) -> str:
        """Identity of the exact v1 source; legacy files have no checksum."""
        if self.source["kind"] == "public":
            return release_source_ref(self.source["datasetId"], self.source["version"])
        return local_source_ref(self.source["id"])

    def row_reference(self, ordinal: int) -> str:
        return row_ref(self.source_revision, ordinal)

    def measurement_reference(self, ordinal: int, field: int) -> str:
        return local_measurement_ref(self.row_reference(ordinal), field_ref(self.source_revision, field))

    def row_batches(self, size: int = 4096) -> Iterator[list[RawRow]]:
        """Return original rows in source ordinal order."""
        size = _batch_size(size)
        last = 0
        while rows := self._db.execute(
            "SELECT ordinal, cells FROM studio_rows WHERE ordinal > ? ORDER BY ordinal LIMIT ?",
            [last, size],
        ).fetchall():
            yield [RawRow(*row) for row in rows]
            last = rows[-1][0]

    def value_batches(self, size: int = 4096) -> Iterator[list[AnalyticalValue]]:
        """Return typed values and their conversion statuses in source order."""
        size = _batch_size(size)
        ordinal, field = 0, -1
        while rows := self._db.execute(
            "SELECT ordinal, field, value, status FROM studio_values "
            "WHERE (ordinal, field) > (?, ?) ORDER BY ordinal, field LIMIT ?",
            [ordinal, field, size],
        ).fetchall():
            yield [AnalyticalValue(*row) for row in rows]
            ordinal, field = rows[-1][:2]

    def observation_batches(self, size: int = 4096) -> Iterator[list[Observation]]:
        """Return observation identity and context in source order."""
        size = _batch_size(size)
        last = 0
        while rows := self._db.execute(
            "SELECT ordinal, experiment, series, method, branch, step, conditions, replicate "
            "FROM studio_observations WHERE ordinal > ? ORDER BY ordinal LIMIT ?",
            [last, size],
        ).fetchall():
            yield [Observation(*row) for row in rows]
            last = rows[-1][0]

    def export_copy(self, destination: str | Path, *, overwrite: bool = False) -> None:
        """Export this checkpointed file, preserving opaque module settings."""
        if Path(destination).resolve() == self._path:
            raise ValueError("Choose a different destination from the open project.")
        with _staged_output(destination, overwrite=overwrite) as stage:
            with self._path.open("rb") as source, stage.open("xb") as target:
                shutil.copyfileobj(source, target, length=_FILE_CHUNK_BYTES)
            with open_project(stage):
                pass


@contextmanager
def open_project(path: str | Path) -> Iterator[ProjectReader]:
    """Open a checkpointed project locally and release its database handle on exit."""
    path = Path(path).resolve(strict=True)
    if not path.is_file():
        raise ProjectFormatError("Choose a local project file.")
    wal = path.with_name(path.name + ".wal")
    if wal.exists() and wal.stat().st_size:
        raise ProjectFormatError("Checkpoint the original database before opening it as a project.")
    db = _connect(path, read_only=True)
    try:
        yield ProjectReader(path, db)
    finally:
        db.close()


def _write_rows(db, rows: Iterable[RawRow], width: int) -> None:
    iterator = iter(rows)
    last = 0
    while batch := list(islice(iterator, _INSERT_ROWS)):
        for row in batch:
            if (
                type(row.ordinal) is not int
                or not last < row.ordinal <= _MAX_BIGINT
                or len(row.cells) != width
                or any(not isinstance(cell, str) for cell in row.cells)
            ):
                raise ProjectFormatError(
                    "Rows require increasing ordinals and one string per source field."
                )
            last = row.ordinal
        values = ", ".join(["(?::BIGINT, ?::VARCHAR[])"] * len(batch))
        db.execute(
            "INSERT INTO studio_rows VALUES " + values, [item for row in batch for item in row]
        )


def _write_observations(db, observations: Iterable[Observation]) -> None:
    iterator = iter(observations)
    last = 0
    while batch := list(islice(iterator, _INSERT_ROWS)):
        for observation in batch:
            if (
                type(observation.ordinal) is not int
                or not last < observation.ordinal <= _MAX_BIGINT
                or type(observation.step) is not int
                or not 0 <= observation.step <= _MAX_BIGINT
                or any(
                    not isinstance(value, str) or not value.strip()
                    for value in (
                        observation.experiment,
                        observation.series,
                        observation.method,
                        observation.branch,
                        observation.conditions,
                    )
                )
                or not isinstance(observation.replicate, str)
            ):
                raise ProjectFormatError("Invalid observation identity or acquisition step.")
            last = observation.ordinal
        values = ", ".join(["(?::BIGINT, ?, ?, ?, ?, ?::BIGINT, ?, ?)"] * len(batch))
        db.execute(
            "INSERT INTO studio_observations VALUES " + values,
            [item for row in batch for item in row],
        )
    if (
        last
        and db.execute(
            "SELECT 1 FROM studio_observations ANTI JOIN studio_rows USING (ordinal) LIMIT 1"
        ).fetchone()
    ):
        raise ProjectFormatError("An observation points to a missing source row.")


def write_project(
    destination: str | Path,
    source: ProjectSource,
    rows: Iterable[RawRow] = (),
    *,
    observations: Iterable[Observation] = (),
    overwrite: bool = False,
) -> None:
    """Write a v1 project from ordered rows and explicit field mappings."""
    source = read_source(source)
    metadata = json.dumps(source, ensure_ascii=False, separators=(",", ":"))
    if len(metadata.encode("utf-16-le")) > 2 * V1["maxMetadataChars"]:
        raise ProjectFormatError("Project metadata is too large.")
    with (
        _staged_output(destination, overwrite=overwrite) as stage,
        _connect(stage, read_only=False) as db,
    ):
        db.execute(project_sql("v1.sql"))
        db.execute(
            "INSERT INTO studio_project VALUES (?, ?, ?, ?)",
            [
                V1["format"],
                V1["version"],
                metadata,
                json.dumps(V1["emptyWorkspace"], separators=(",", ":")),
            ],
        )
        if source["kind"] == "local":
            _write_rows(db, rows, len(source["columns"]))
            if source["observations"]:
                _write_observations(db, observations)
            elif next(iter(observations), None) is not None:
                raise ProjectFormatError("Enable observation metadata for this source.")
            convert = project_sql("v1-typed-field.sql")
            for index, field in enumerate(source["columns"]):
                if mapping := field["mapping"]:
                    quantity = mapping["quantity"]
                    factor = unit_factor(quantity, mapping["inputUnit"]) / unit_factor(
                        quantity, mapping["analysisUnit"]
                    )
                    db.execute(convert, [index + 1, source["decimal"], factor, index])
        elif next(iter(rows), None) is not None or next(iter(observations), None) is not None:
            raise ProjectFormatError("A pinned public source stores only its release reference.")
        db.execute("CHECKPOINT")
