"""Portable metadata for the existing GeoLab v1 DuckDB format."""

import json
from importlib.resources import files
from typing import Literal, NotRequired, TypedDict

_RESOURCES = files(__package__)
V1 = json.loads(_RESOURCES.joinpath("v1.json").read_text(encoding="utf-8"))
_UNITS = json.loads(_RESOURCES.joinpath("units-v1.json").read_text(encoding="utf-8"))


class ProjectFormatError(ValueError):
    """The project is malformed or uses an unsupported contract."""


class FieldMapping(TypedDict):
    quantity: str
    inputUnit: str
    analysisUnit: str
    conversion: NotRequired[str]


class Field(TypedDict):
    name: str
    reportedUnit: str | None
    mapping: FieldMapping | None


class LocalSource(TypedDict):
    kind: Literal["local"]
    id: str
    name: str
    decimal: Literal[".", ","]
    columns: list[Field]
    observations: bool
    observationMapping: NotRequired[dict[str, int]]


class PublicSource(TypedDict):
    kind: Literal["public"]
    datasetId: str
    version: str


ProjectSource = LocalSource | PublicSource


def project_sql(name: str) -> str:
    return _RESOURCES.joinpath(name).read_text(encoding="utf-8")


def unit_factor(quantity: str, unit: str) -> float:
    try:
        return _UNITS["quantities"][quantity][_UNITS["aliases"].get(unit, unit)]
    except KeyError as error:
        raise ProjectFormatError("Unknown analytical field unit.") from error


def _record(value) -> dict:
    if not isinstance(value, dict):
        raise ProjectFormatError("Invalid project metadata.")
    return value


def _string(value, maximum: int = 1024) -> str:
    if not isinstance(value, str) or len(value.encode("utf-16-le", "surrogatepass")) > maximum * 2:
        raise ProjectFormatError("Invalid project metadata.")
    return value


def _identifier(value) -> str:
    result = _string(value, 256)
    if not result.strip().strip("\ufeff").strip():
        raise ProjectFormatError("Invalid project reference.")
    return result


def _mapping(value) -> FieldMapping | None:
    if value is None:
        return None
    mapping = _record(value)
    quantity = _identifier(mapping.get("quantity"))
    input_unit = _string(mapping.get("inputUnit"), 80)
    analysis_unit = _string(mapping.get("analysisUnit"), 80)
    conversion = _UNITS["conversion"]
    if mapping.get("conversion", conversion) != conversion:
        raise ProjectFormatError("Unsupported analytical conversion.")
    unit_factor(quantity, input_unit)
    unit_factor(quantity, analysis_unit)
    return {
        "quantity": quantity,
        "inputUnit": input_unit,
        "analysisUnit": analysis_unit,
        "conversion": conversion,
    }


def read_source(value) -> ProjectSource:
    item = _record(value)
    if item.get("kind") == "public":
        return {
            "kind": "public",
            "datasetId": _identifier(item.get("datasetId")),
            "version": _identifier(item.get("version")),
        }
    columns, decimal, observations = (
        item.get(key) for key in ("columns", "decimal", "observations")
    )
    if (
        item.get("kind") != "local"
        or decimal not in (".", ",")
        or not isinstance(columns, list)
        or not 1 <= len(columns) <= V1["maxColumns"]
        or not isinstance(observations, bool)
    ):
        raise ProjectFormatError("Invalid project source.")
    fields: list[Field] = []
    for column in columns:
        field = _record(column)
        if not {"reportedUnit", "mapping"} <= field.keys():
            raise ProjectFormatError("Invalid project field.")
        unit = field["reportedUnit"]
        fields.append(
            {
                "name": _string(field.get("name")),
                "reportedUnit": None if unit is None else _string(unit, 80),
                "mapping": _mapping(field["mapping"]),
            }
        )
    source: LocalSource = {
        "kind": "local",
        "id": _identifier(item.get("id")),
        "name": _string(item.get("name")),
        "decimal": decimal,
        "columns": fields,
        "observations": observations,
    }
    if "observationMapping" in item:
        mapping = _record(item["observationMapping"])
        indices = {}
        for key in V1["observationFields"]:
            index = mapping.get(key)
            if type(index) is not int or not 0 <= index < len(fields):
                raise ProjectFormatError("Invalid observation mapping.")
            indices[key] = index
        source["observationMapping"] = indices
    return source
