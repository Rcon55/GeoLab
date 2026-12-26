"""Stable scientific references and explicit, non-joining table relationships."""

import json
import re
from collections.abc import Iterable
from dataclasses import dataclass
from importlib.resources import files

VERSION = json.loads(files("geolab").joinpath("identity-v1.json").read_text(encoding="utf-8"))["version"]


def _key(kind: str, *parts) -> str:
    return json.dumps([VERSION, kind, *parts], ensure_ascii=False, separators=(",", ":"))


def _identifier(value: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Missing scientific identity.")
    return value


def local_source_ref(source_id: str) -> str:
    return _key("local", _identifier(source_id))


def release_source_ref(dataset: str, version: str) -> str:
    return _key("release", _identifier(dataset), _identifier(version))


def row_ref(source: str, ordinal: int) -> str:
    if type(ordinal) is not int or ordinal < 1:
        raise ValueError("Invalid source ordinal.")
    return _key("row", source, str(ordinal))


def field_ref(source: str, ordinal: int) -> str:
    if type(ordinal) is not int or ordinal < 0:
        raise ValueError("Invalid source field.")
    return _key("field", source, str(ordinal))


def local_measurement_ref(row: str, field: str) -> str:
    return _key("cell", row, field)


def entity_ref(kind: str, source: str, components: Iterable[str]) -> str:
    parts = [_identifier(part) for part in components]
    if not parts or kind not in {"sample", "experiment", "series", "step"}:
        raise ValueError("Missing scientific identity.")
    return _key(kind, source, parts)


def release_measurement_ref(
    source: str, experiment: str, series: str, step: str, replicate: int
) -> str:
    if type(replicate) is not int or not 0 <= replicate < 2**53:
        raise ValueError("Invalid replicate identity.")
    return _key(
        "measurement", source, _identifier(experiment), _identifier(series),
        _identifier(step), str(replicate),
    )


@dataclass
class RelationGroup:
    left: list[str]
    right: list[str]


@dataclass(frozen=True)
class TableRelation:
    id: str
    revision: int
    left: str
    right: str
    left_fields: tuple[str, ...]
    right_fields: tuple[str, ...]
    cardinality: str
    level: str = "sample"
    direction: str = "both"
    missing: str = "unlinked"
    repeats: str = "preserve"


@dataclass
class RelationIndex:
    groups: dict[tuple[str, ...], RelationGroup]
    missing_left: list[str]
    missing_right: list[str]
    violations: list[tuple[str, ...]]
    potential_pairs: int
    row_groups: dict[str, tuple[tuple[str, ...], str]]

    def project(self, selected: Iterable[str]) -> set[str]:
        if self.violations:
            return set()
        result: set[str] = set()
        visited = set()
        for row in selected:
            ref = self.row_groups.get(row)
            if ref is None or ref in visited:
                continue
            visited.add(ref)
            group, side = ref
            result.update(self.groups[group].right if side == "left" else self.groups[group].left)
        return result


def inspect_relation(left, right, cardinality: str, width: int) -> RelationIndex:
    """Index exact nonempty source key components; keep repeated rows separate."""
    if cardinality not in {"1:1", "1:N", "N:1", "N:M"} or width < 1:
        raise ValueError("Invalid relation definition.")
    groups: dict[tuple[str, ...], RelationGroup] = {}
    missing = {"left": [], "right": []}
    row_groups = {}
    seen = set()
    for side, rows in (("left", left), ("right", right)):
        for row, components in rows:
            if row in seen or len(components) != width:
                raise ValueError("Invalid relation record identity or key.")
            seen.add(row)
            if any(value is None or not value.strip() for value in components):
                missing[side].append(row)
                continue
            key = tuple(components)
            group = groups.setdefault(key, RelationGroup([], []))
            getattr(group, side).append(row)
            row_groups[row] = (key, side)
    violations, pairs = [], 0
    for key, group in groups.items():
        a, b = len(group.left), len(group.right)
        if a and b:
            pairs += a * b
            if (cardinality.startswith("1") and a > 1) or (cardinality.endswith("1") and b > 1):
                violations.append(key)
    return RelationIndex(groups, missing["left"], missing["right"], violations, pairs, row_groups)


def inspect_table_relation(relation: TableRelation, left, right) -> RelationIndex:
    """Validate the exact source scope of a versioned relationship before indexing."""
    def in_source(ref, kind, source):
        try:
            parts = json.loads(ref)
            ordinal = r"[1-9][0-9]*" if kind == "row" else r"0|[1-9][0-9]*"
            return (isinstance(parts, list) and len(parts) == 4
                    and parts[:3] == [VERSION, kind, source]
                    and isinstance(parts[3], str) and re.fullmatch(ordinal, parts[3]) is not None)
        except (TypeError, ValueError):
            return False

    if (not relation.id or type(relation.revision) is not int or not 1 <= relation.revision < 2**53
            or relation.level != "sample" or relation.direction != "both"
            or relation.missing != "unlinked" or relation.repeats != "preserve"
            or relation.left == relation.right or not relation.left_fields
            or len(relation.left_fields) != len(relation.right_fields)
            or len(set(relation.left_fields)) != len(relation.left_fields)
            or len(set(relation.right_fields)) != len(relation.right_fields)
            or not all(in_source(field, "field", relation.left) for field in relation.left_fields)
            or not all(in_source(field, "field", relation.right) for field in relation.right_fields)):
        raise ValueError("Choose distinct sources and corresponding key fields.")

    def validate(rows, source):
        for row, components in rows:
            if not in_source(row, "row", source):
                raise ValueError("Invalid relation record identity or key.")
            yield row, components

    return inspect_relation(validate(left, relation.left), validate(right, relation.right), relation.cardinality, len(relation.left_fields))
