"""Quality rules for normalized capillary observations.

Reference implementation. ``capillary_quality.ts`` applies the same rules in Studio and both
are checked against ``tests/fixtures/s05_curves.json``. The audit never edits, fills, averages
or excludes measurements.
"""

import json
from collections import defaultdict
from collections.abc import Iterable, Mapping
from itertools import pairwise
from math import isfinite

from geolab.identity import release_measurement_ref, release_source_ref

RULES_VERSION = "geolab-capillary-quality-v1"

# Rounding allowed when one test was read from two source files, as a saturation fraction.
DOUBLE_READING_TOLERANCE = 0.0011
DOUBLE_READING_STEPS = 5
SAME_PRESSURE = 1e-6

ERROR, WARNING = "error", "warning"


def _present(value) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _number(value) -> bool:
    if type(value) not in (int, float):
        return False
    try:
        return isfinite(value)
    except OverflowError:
        return False


def _index(value) -> bool:
    return type(value) is int and 0 <= value < 2**53


def _measurement_ref(row: Mapping) -> str | None:
    if _present(row.get("measurement_ref")):
        return row["measurement_ref"]
    try:
        return release_measurement_ref(
            release_source_ref(row.get("dataset_id"), row.get("version")),
            row.get("experiment_id"), row.get("series_id"), row.get("step_id"),
            row.get("replicate_index"),
        )
    except ValueError:
        return None


def segment_key(row: Mapping) -> str:
    """Identify one curve segment within its release or local revision."""
    return json.dumps(
        [row.get(name) for name in (
            "dataset_id", "version", "sample_id", "experiment_id",
            "branch", "cycle_index", "replicate_index",
        )],
        ensure_ascii=False, separators=(",", ":"),
    )


def _unique(values: Iterable) -> list:
    return list(dict.fromkeys(values))


def audit_curves(rows: Iterable[Mapping]) -> dict:
    """Report issues of observations with pressure in Pa and saturation as a fraction."""
    segments: dict[str, list[Mapping]] = {}
    report = {
        "rules": RULES_VERSION, "segments": 0, "checkedSteps": 0, "usablePairs": 0,
        "errors": 0, "warnings": 0, "monotonicComparisons": 0, "issues": [],
    }

    def flag(code, severity, group, step, segment, related=None, matched=0):
        first = group[0]
        report["issues"].append({
            "code": code, "severity": severity, "segment": segment,
            "experiment": first.get("experiment_id") or "", "step": step,
            "measurements": _unique(ref for row in group if (ref := _measurement_ref(row))),
            "sourceLocators": _unique(
                row["source_locator"] for row in group
                if isinstance(row.get("source_locator"), str)
            ),
            "related": related, "matched": matched,
        })
        report["errors" if severity == ERROR else "warnings"] += 1

    for row in rows:
        if row.get("property_code") not in ("capillary_pressure", "saturation"):
            continue
        if not _present(row.get("experiment_id")) or not _present(row.get("step_id")):
            flag("missingIdentity", ERROR, [row], None, None)
            continue
        segments.setdefault(segment_key(row), []).append(row)
    report["segments"] = len(segments)

    samples: dict[str, list[tuple[str, list]]] = {}
    for segment, group in segments.items():
        pairs = _check_steps(segment, group, report, flag)
        report["usablePairs"] += len(pairs)
        if len(pairs) < 2:
            flag("insufficientPairs", WARNING, group[:1], None, segment)
        pairs.sort(key=lambda pair: pair[0]["step_index"])
        _check_mercury_direction(segment, pairs, report, flag)
        _check_step_order(segment, pairs, flag)
        if pairs:
            first = pairs[0][0]
            sample = json.dumps([first.get(name) for name in
                                 ("dataset_id", "version", "sample_id")])
            samples.setdefault(sample, []).append((segment, pairs))
    for curves in samples.values():
        _check_double_reading(curves, flag)
    return report


def _check_steps(segment, rows, report, flag) -> list[tuple[Mapping, Mapping]]:
    """Return the (pressure, saturation) pairs that pass the base rules."""
    steps: dict[str, list[Mapping]] = {}
    steps_by_index = defaultdict(int)
    series = {"capillary_pressure": set(), "saturation": set()}
    for row in rows:
        steps.setdefault(row["step_id"], []).append(row)
        series[row["property_code"]].add(row.get("series_id"))
    if any(len(ids) > 1 for ids in series.values()):
        flag("multipleSeries", WARNING, rows[:1], None, segment)
    for group in steps.values():
        steps_by_index[group[0].get("step_index")] += 1

    pairs = []
    for step, group in steps.items():
        report["checkedSteps"] += 1
        valid = True
        index = group[0].get("step_index")
        if (not _index(index) or any(row.get("step_index") != index for row in group)
                or steps_by_index[index] > 1):
            flag("invalidStepOrder", ERROR, group, step, segment)
            valid = False
        for row in group:
            saturation = row["property_code"] == "saturation"
            value = row.get("value")
            if row.get("unit_code") != ("1" if saturation else "Pa"):
                flag("unexpectedUnit", ERROR, [row], step, segment)
                valid = False
            if not _number(value):
                flag("invalidValue", ERROR, [row], step, segment)
                valid = False
            elif saturation and not 0 <= value <= 1:
                flag("saturationRange", ERROR, [row], step, segment)
                valid = False

        pressure = [row for row in group if row["property_code"] == "capillary_pressure"]
        saturation = [row for row in group if row["property_code"] == "saturation"]
        if len(pressure) > 1 or len(saturation) > 1:
            flag("ambiguousPair", ERROR, group, step, segment)
        if not pressure or not saturation:
            flag("missingPair", WARNING, group, step, segment)
        if not valid or len(pressure) != 1 or len(saturation) != 1:
            continue
        condition = "effective_condition_set_id"
        if pressure[0].get(condition) != saturation[0].get(condition):
            flag("conditionMismatch", ERROR, group, step, segment)
            continue
        if any(row.get("quality_flag") not in ("accepted", "unreviewed") for row in group):
            flag("excludedQuality", WARNING, group, step, segment)
            continue
        pairs.append((pressure[0], saturation[0]))
    return pairs


def _check_mercury_direction(segment, pairs, report, flag) -> None:
    for previous, current in pairwise(pairs):
        condition = current[0].get("effective_condition_set_id")
        if (current[0]["step_index"] != previous[0]["step_index"] + 1
                or current[0]["value"] <= previous[0]["value"]
                or not _present(condition)
                or condition != previous[0].get("effective_condition_set_id")
                or any(s.get("phase") != "mercury" or s.get("method_code") != "micp"
                       or p.get("method_code") != "micp" or p.get("branch") != "drainage"
                       for p, s in (previous, current))
                or any(a.get("series_id") != b.get("series_id")
                       for a, b in zip(previous, current))):
            continue
        report["monotonicComparisons"] += 1
        if previous[1]["value"] - current[1]["value"] > 1e-10:
            flag("reversedSaturation", WARNING, [previous[1], current[1]],
                 current[1]["step_id"], segment)


def _check_step_order(segment, pairs, flag) -> None:
    """Pressure from nonwetting to wetting phase rises in drainage and falls in imbibition."""
    for (previous, _), (current, _) in pairwise(pairs):
        direction = {"drainage": 1, "imbibition": -1}.get(current.get("branch"))
        if direction is None or previous.get("series_id") != current.get("series_id"):
            continue
        if any(row.get("method_code") != "micp"
               and row.get("pressure_convention") != "nonwetting_minus_wetting"
               for row in (previous, current)):
            continue
        noise = 1e-9 * max(abs(previous["value"]), abs(current["value"]))
        if (current["value"] - previous["value"]) * direction < -noise:
            flag("stepOrder", WARNING, [previous, current], current["step_id"], segment)
            return


def _once_per_pressure(pairs) -> list[tuple[float, float]]:
    """Keep pressures observed once. A repeated pressure has no single saturation to compare."""
    points = sorted((p["value"], s["value"]) for p, s in pairs)
    return [
        point for i, point in enumerate(points)
        if not (i and _same_pressure(points[i - 1][0], point[0]))
        and not (i + 1 < len(points) and _same_pressure(point[0], points[i + 1][0]))
    ]


def _same_pressure(a: float, b: float) -> bool:
    return abs(a - b) <= SAME_PRESSURE * max(abs(a), abs(b))


def _matched_steps(a, b) -> int:
    """Count shared pressures, or return 0 when the curves are not one repeated reading."""
    i = j = 0
    shared = []
    while i < len(a) and j < len(b):
        if _same_pressure(a[i][0], b[j][0]):
            if abs(a[i][1] - b[j][1]) > DOUBLE_READING_TOLERANCE + 1e-12:
                return 0
            shared.append(a[i][1])
            i += 1
            j += 1
        elif a[i][0] < b[j][0]:
            i += 1
        else:
            j += 1
    distinct, last = 0, None
    for value in sorted(shared):
        if last is None or value - last > DOUBLE_READING_TOLERANCE + 1e-12:
            distinct, last = distinct + 1, value
    return len(shared) if distinct >= DOUBLE_READING_STEPS else 0


def _comparable(a: tuple[Mapping, Mapping], b: tuple[Mapping, Mapping]) -> bool:
    names = ("method_code", "phase", "saturation_basis")
    if any(a[1].get(name) != b[1].get(name) for name in names):
        return False
    # Different recorded branches or cycles are different parts of a test, even if they overlap.
    unknown = (None, "", "unknown")
    return all(
        a[0].get(name) in unknown or b[0].get(name) in unknown or a[0][name] == b[0][name]
        for name in ("branch", "cycle_index")
    )


def _check_double_reading(curves, flag) -> None:
    points = [_once_per_pressure(pairs) for _, pairs in curves]
    for i, (segment, pairs) in enumerate(curves):
        for j in range(i + 1, len(curves)):
            related, other = curves[j]
            if not _comparable(pairs[0], other[0]):
                continue
            matched = _matched_steps(points[i], points[j])
            if matched:
                flag("doubleReading", WARNING, [pairs[0][0], other[0][0]], None,
                     segment, related, matched)
