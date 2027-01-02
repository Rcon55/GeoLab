"""Read-only access to projects of versions 2 and 3: several sources, their corrections and opaque objects."""

import json
import math
from array import array
from collections.abc import Iterator
from pathlib import Path
from typing import NamedTuple

from geolab.corrections import effective_patches
from geolab.identity import field_ref, local_measurement_ref, local_source_ref, row_ref
from geolab.table_query import parse_number
from geolab.units.dictionary import is_own_quantity, log_unit_factor, unit_factor
from geolab.well_logs import LogCurve, LogSet

from .contract import ProjectFormatError, project_sql
from .records import AnalyticalValue, RawRow, batch_size, copy_project

V2 = json.loads(project_sql("v2.json"))


class ProjectObject(NamedTuple):
    """An object of Studio. Its body is JSON that other modules preserve and do not interpret."""

    kind: str
    id: str
    body: str


def _invalid(message: str = "Invalid project source.") -> ProjectFormatError:
    return ProjectFormatError(message)


def _table(body: dict) -> None:
    columns, history = body["columns"], body["history"]
    if body["decimal"] not in (".", ",") or not 1 <= len(columns) <= V2["maxColumns"]:
        raise _invalid()
    for column in columns:
        if (column["quantity"] is None) != (column["unit"] is None):
            raise _invalid()
        if column["quantity"] is not None:
            try:
                unit_factor(column["quantity"], column["unit"])
            except KeyError as error:
                raise _invalid("Unknown analytical field unit.") from error
    if history is not None:
        known = {"original"}
        for operation in history["operations"]:
            # An operation follows the one it changes, so a chain always ends at the original values.
            if operation["id"] in known or operation["parent"] not in known:
                raise _invalid()
            known.add(operation["id"])
        if history["current"] not in known or not known.issuperset(history["redo"]):
            raise _invalid()


class SessionReader:
    """Read-only handle of a project of version 2 or 3. Obtain it with open_project()."""

    def __init__(self, path: Path, db, version: int):
        self._path = path
        self._db = db
        self.version = version
        shapes = dict(db.execute(project_sql("v2-shapes.sql")).fetchall())
        if any(shapes.get(table) != shape for table, shape in V2["tables"].items()):
            raise ProjectFormatError("Invalid GeoLab project schema.")
        limit = V2["maxBodyChars"]
        rows = db.execute(
            "SELECT id, kind, CASE WHEN length(body) <= ? THEN body END FROM project_sources "
            "ORDER BY position LIMIT ?",
            [limit, V2["maxSources"] + 1],
        ).fetchall()
        if len(rows) > V2["maxSources"]:
            raise _invalid()
        self.sources: dict[str, dict] = {}
        for identifier, kind, text in rows:
            try:
                body = json.loads(text)
                if (body["id"], body["kind"]) != (identifier, kind) or identifier in self.sources:
                    raise _invalid()
                if kind == "local":
                    _table(body)
                elif kind == "public":
                    if not body["datasetId"].strip() or not body["version"].strip():
                        raise _invalid()
                elif kind == "log":
                    if len({curve["position"] for curve in body["curves"]}) != len(body["curves"]):
                        raise _invalid()
                    for curve in body["curves"]:
                        quantity = curve["quantity"]
                        if quantity and log_unit_factor(quantity, curve["unit"]) is None:
                            raise _invalid("Unknown unit of a curve.")
                else:
                    raise _invalid()
            except (AttributeError, KeyError, TypeError, ValueError, RecursionError) as error:
                raise error if isinstance(error, ProjectFormatError) else _invalid() from error
            self.sources[identifier] = body
        metadata = db.execute(
            "SELECT workspace FROM studio_project WHERE length(workspace) <= ?", [limit]
        ).fetchone()
        if metadata is None:
            raise ProjectFormatError("Invalid project metadata.")
        self.workspace_payload: str = metadata[0]

    def _source(self, identifier: str, kind: str) -> dict:
        source = self.sources[identifier]
        if source["kind"] != kind:
            raise ValueError(f"The source is not of the kind {kind}.")
        return source

    def history(self, source: str) -> dict:
        """Corrections of a table in the form that geolab.corrections works with."""
        body = self._source(source, "local")
        if body["history"] is None:
            return {"current": "original", "operations": [], "redo": []}
        origin, patches = local_source_ref(source), {}
        for revision, ordinal, field, original, previous, value, unit in self._db.execute(
            "SELECT revision, ordinal, field, original, previous, value, unit FROM project_patches "
            "WHERE source = ? ORDER BY revision, position",
            [source],
        ).fetchall():
            row, column = row_ref(origin, ordinal), field_ref(origin, field)
            patches.setdefault(revision, []).append(
                {
                    "row": row,
                    "field": column,
                    "measurementRef": local_measurement_ref(row, column),
                    "originalValue": original,
                    "previousValue": previous,
                    "newValue": value,
                    "unit": unit,
                    "valueStatus": "valid" if value.strip() else "missing",
                }
            )
        return {
            "current": body["history"]["current"],
            "redo": body["history"]["redo"],
            "operations": [
                {
                    "version": 1,
                    "id": item["id"],
                    "source": origin,
                    "parent": item["parent"],
                    "revision": item["id"],
                    "author": item["author"],
                    "reason": item["reason"],
                    "time": item["time"],
                    "patches": patches.get(item["id"], []),
                    **({"reset": True} if item["reset"] else {}),
                }
                for item in body["history"]["operations"]
            ],
        }

    def row_batches(
        self, source: str, size: int = 4096, *, corrected: bool = False
    ) -> Iterator[list[RawRow]]:
        """Return the cells of a table in source order, as received or with current corrections."""
        self._source(source, "local")
        size, origin, last = batch_size(size), local_source_ref(source), 0
        changes: dict[int, list[tuple[int, str]]] = {}
        if corrected:
            for patch in effective_patches(self.history(source)).values():
                ordinal, field = (int(json.loads(patch[key])[3]) for key in ("row", "field"))
                if row_ref(origin, ordinal) != patch["row"]:
                    raise _invalid("Invalid correction of a project.")
                changes.setdefault(ordinal, []).append((field, patch["newValue"]))
        while rows := self._db.execute(
            "SELECT ordinal, cells FROM project_rows WHERE source = ? AND ordinal > ? "
            "ORDER BY ordinal LIMIT ?",
            [source, last, size],
        ).fetchall():
            batch = [RawRow(ordinal, list(cells)) for ordinal, cells in rows]
            for row in batch:
                for field, value in changes.get(row.ordinal, ()):
                    row.cells.extend([""] * (field + 1 - len(row.cells)))
                    row.cells[field] = value
            yield batch
            last = rows[-1][0]

    def value_batches(
        self, source: str, size: int = 4096, *, corrected: bool = False
    ) -> Iterator[list[AnalyticalValue]]:
        """Return typed values of the fields with a declared unit, in the first unit of the quantity."""
        body = self._source(source, "local")
        factors = [
            (index, unit_factor(column["quantity"], column["unit"]))
            for index, column in enumerate(body["columns"])
            if column["quantity"] is not None
        ]
        for rows in self.row_batches(source, size, corrected=corrected):
            values = []
            for ordinal, cells in rows:
                for index, factor in factors:
                    raw = cells[index] if index < len(cells) else ""
                    number = parse_number(raw, body["decimal"])
                    value = None if number is None else number * factor
                    if value is not None and not math.isfinite(value):
                        value = None
                    status = (
                        "missing" if not raw.strip() else "invalid" if value is None else "valid"
                    )
                    values.append(AnalyticalValue(ordinal, index, value, status))
            yield values

    def _samples(self, source: str, position: int) -> array:
        samples = array("d")
        for (part,) in self._db.execute(
            "SELECT samples FROM project_curves WHERE source = ? AND position = ? ORDER BY part",
            [source, position],
        ).fetchall():
            samples.extend(math.nan if value is None else value for value in part)
        return samples

    def logs(self, source: str) -> LogSet:
        """Return the curves of a well log. A missing sample is NaN."""
        body = self._source(source, "log")
        depths = self._samples(source, V2["depthPosition"])
        curves = [
            LogCurve(
                position=curve["position"],
                name=curve["name"],
                unit=curve["unit"],
                description=curve["description"],
                values=self._samples(source, curve["position"]),
                shape=tuple(curve["shape"]),
                origin=curve["origin"],
            )
            for curve in body["curves"]
        ]
        if any(len(curve.values) != len(depths) * math.prod(curve.shape) for curve in curves):
            raise _invalid("A curve of the project does not follow its depths.")
        return LogSet(
            version=body["version"],
            well=body["well"],
            depth_name=body["depthName"],
            depth_unit=body["depthUnit"],
            depths_m=depths,
            direction=body["direction"],
            curves=curves,
            depth_kind=body["depthKind"],
        )

    def objects(self) -> list[ProjectObject]:
        """Return the objects of Studio in their order."""
        return [
            ProjectObject(*row)
            for row in self._db.execute(
                "SELECT kind, id, body FROM project_objects WHERE length(body) <= ? ORDER BY position",
                [V2["maxBodyChars"]],
            ).fetchall()
        ]

    def own_quantities(self) -> dict[str, dict]:
        """Name and group of every quantity that a person added and the data use, by its id."""
        found = {}
        for item in self.objects():
            if item.kind != "dictionary":
                continue
            try:
                for entry in json.loads(item.body)["quantities"]:
                    text = all(isinstance(entry[key], str) for key in ("id", "name", "group"))
                    if not text or not is_own_quantity(entry["id"]) or entry["id"] in found:
                        raise _invalid()
                    found[entry["id"]] = {"name": entry["name"], "group": entry["group"]}
            except (KeyError, TypeError, ValueError, RecursionError) as error:
                raise error if isinstance(error, ProjectFormatError) else _invalid() from error
        return found

    def export_copy(self, destination: str | Path, *, overwrite: bool = False) -> None:
        """Export this checkpointed file with every object, including the ones Core does not know."""
        copy_project(self._path, destination, overwrite=overwrite)
