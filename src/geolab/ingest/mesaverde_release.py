"""Build the restructured Mesaverde release from the pinned public snapshot.

The build reads ``paired-0.2`` and never opens the source workbooks, a network or a database.
Reported values stay as they are. What changes is which readings are published, how the parts
of one test are grouped, the order of steps and the structured test conditions.
"""

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, replace
from itertools import combinations, pairwise
from pathlib import Path

from geolab.dataset_profile import describe_release, read_card
from geolab.ingest.mesaverde_detail import CONDITIONS, PSI_TO_PA
from geolab.ingest.mesaverde_publication import release_sql
from geolab.petrophysics.capillary_quality import DOUBLE_READING_STEPS, DOUBLE_READING_TOLERANCE
from geolab.public_data import (
    SECTIONS,
    PublicRow,
    PublicSnapshot,
    ReleaseRef,
    load_public_release,
    read_saved_snapshot,
    saved_snapshot,
)

SOURCE = ReleaseRef("mesaverde-2009", "paired-0.2")
TARGET = ReleaseRef("mesaverde-2009", "paired-0.3")
TRANSFORM = "geolab-mesaverde-release-v1"
NOT_PUBLISHED = "not published"

_CURVE = ("capillary_pressure", "saturation")
_PROTOCOLS = {label: title for title, label in CONDITIONS.items()}
# How the source abbreviates the test type in its sheet names.
_SHEET_MARK = {"ambient": "_Amb_", "confined": "_C.S._", "cyclic": "_Drain"}
_CONFINING = re.compile(r"Net Confining (?:Pressure|Stress) = ([\d,]+) psi\b")
_DEPTH = re.compile(r"-\s*(\d+(?:\.\d+)?)\s*ft\s*(\([^)]+\))\s*$", re.IGNORECASE)
_CYCLIC_BLOCKS = [1, 2, 3, 4, 5, 6]
_REVERSED = "Step order: from highest to lowest pressure, inferred from the sheet's blocks"
_EPSILON = 1e-12


class ReleaseBuildError(ValueError):
    """The snapshot is not the expected input or cannot be restructured without guessing."""


@dataclass(frozen=True)
class ExpectedInput:
    """Identity of the snapshot that the build accepts."""

    ref: ReleaseRef
    sha256: str


MESAVERDE_INPUT = ExpectedInput(SOURCE, "8fc21b5c6612c39d7d11809579be911f6b35d017e54fd94749abee7847a32188")


def snapshot_sha256(snapshot: PublicSnapshot) -> str:
    """Digest every record. Page boundaries, key order and catalog entry do not matter."""
    digest = hashlib.sha256()
    for section in SECTIONS:
        records = sorted(
            json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
            for row in getattr(snapshot, section)
        )
        digest.update(f"{section}:{len(records)}\n".encode())
        for record in records:
            digest.update(record.encode() + b"\n")
    return digest.hexdigest()


class _Curve:
    """One source curve: a block of a detailed sheet or a column of the summary table."""

    def __init__(self, experiment: PublicRow, rows: list[PublicRow]):
        self.experiment = experiment
        self.rows = rows
        self.id = experiment["experiment_id"]
        self.locator = experiment["source_locator"]
        self.sheet = self.locator.split("!")[0]
        try:
            self.notes = json.loads(experiment["description"])
            self.kind = self.notes["condition_label"]
        except (TypeError, ValueError, KeyError):
            raise ReleaseBuildError(f"{self.id}: unreadable curve description") from None
        self.detailed = experiment["source_file_id"] == "detail"
        self.label = self.notes["reported_sample" if self.detailed else "label"]
        if self.kind not in _PROTOCOLS or not rows:
            raise ReleaseBuildError(f"{self.id}: unknown test type or no measurements")
        if self.detailed:
            self.block = self.notes["block"]
        elif self.kind == "cyclic":
            self.block = 2 * rows[0]["cycle_index"] - (rows[0]["branch"] == "drainage")
        else:
            self.block = 1
        steps = defaultdict(dict)
        for row in rows:
            if row["property_code"] in steps[row["step_index"]]:
                raise ReleaseBuildError(f"{self.id}: a step has two readings of one property")
            steps[row["step_index"]][row["property_code"]] = row["value"]
        self.pressures = {
            index: values["capillary_pressure"]
            for index, values in sorted(steps.items())
            if "capillary_pressure" in values
        }
        self.pairs = [
            (values["capillary_pressure"], values["saturation"])
            for _, values in sorted(steps.items())
            if len(values) == 2
        ]
        self.by_pressure = {round(pressure, 3): value for pressure, value in self.pairs}


@dataclass(frozen=True)
class _Comparison:
    shared: int
    conflicts: int
    distinct: int

    @property
    def equal(self) -> bool:
        return self.shared > 0 and not self.conflicts

    @property
    def telling(self) -> bool:
        """Enough different saturations that equality is not a coincidence of flat parts."""
        return self.equal and self.distinct >= DOUBLE_READING_STEPS


def _compare(left: _Curve, right: _Curve) -> _Comparison:
    shared = left.by_pressure.keys() & right.by_pressure.keys()
    return _Comparison(
        len(shared),
        sum(
            abs(left.by_pressure[p] - right.by_pressure[p]) > DOUBLE_READING_TOLERANCE + _EPSILON
            for p in shared
        ),
        len({round(left.by_pressure[p], 3) for p in shared}),
    )


def _text(label: str) -> str:
    return re.sub(r"\s+", "", label).upper()


def _label_match(summary: _Curve, detail: _Curve) -> str | None:
    """Compare the summary label with the end of the detailed label, which adds the well."""
    if _text(detail.label).endswith(_text(summary.label)):
        return "label"
    left, right = _DEPTH.search(summary.label), _DEPTH.search(detail.label)
    if left and right and left.groups() == right.groups():
        return "depth_and_plug"
    return None


def _second_readings(curves: list[_Curve], report: dict) -> dict[str, list[dict]]:
    """Find summary curves that repeat a detailed one. Anything unconfirmed stays published."""
    details = {curve.id: curve for curve in curves if curve.detailed}
    found = defaultdict(list)
    for summary in (curve for curve in curves if not curve.detailed):
        linked = summary.notes.get("detailed_experiments") or []
        candidates = []
        if linked:
            for name in linked:
                if name not in details:
                    raise ReleaseBuildError(f"{summary.id}: unknown detailed curve {name}")
                candidates.append((details[name], "source_link", _compare(summary, details[name])))
        else:
            for detail in details.values():
                basis = _label_match(summary, detail)
                if basis and detail.block == summary.block:
                    candidates.append((detail, basis, _compare(summary, detail)))
        confirmed = [
            item for item in candidates
            if (item[2].equal if item[1] == "source_link" else item[2].telling)
        ]
        if not confirmed:
            report["unconfirmedSummaryCurves"].append({
                "experiment": summary.id, "locator": summary.locator, "label": summary.label,
                "candidates": [
                    {"experiment": detail.id, "locator": detail.locator,
                     "sharedSteps": result.shared, "conflicts": result.conflicts}
                    for detail, _, result in candidates
                ],
            })
            continue
        # Two sheets can hold the same curve. The sheet name then tells which one was meant.
        best = min(
            confirmed,
            key=lambda item: (item[1] == "depth_and_plug",
                              _SHEET_MARK[summary.kind] not in item[0].sheet, item[0].id),
        )
        detail, basis, result = best
        reading = {
            "experiment": summary.id, "locator": summary.locator, "label": summary.label,
            "condition_label": summary.kind, "matched_by": basis, "shared_steps": result.shared,
        }
        found[detail.id].append(reading)
        report["secondReadings"][basis] += 1
        entry = {"summary": summary.id, "summaryLocator": summary.locator,
                 "detail": detail.id, "detailLocator": detail.locator}
        if len(confirmed) > 1:
            report["ambiguousReadings"].append(
                entry | {"otherLocators": [item[0].locator for item in confirmed
                                           if item[0] is not detail]}
            )
        if basis == "depth_and_plug":
            report["labelDifferences"].append(
                entry | {"summaryLabel": summary.label, "detailLabel": detail.label}
            )
        if summary.kind != detail.kind:
            report["testTypeDifferences"].append(
                entry | {"summaryType": summary.kind, "detailType": detail.kind}
            )
    return found


def _tests(details: Iterable[_Curve]) -> list[list[_Curve]]:
    sheets = defaultdict(list)
    for curve in details:
        sheets[curve.sheet].append(curve)
    for sheet, blocks in sheets.items():
        blocks.sort(key=lambda curve: curve.block)
        expected = _CYCLIC_BLOCKS if blocks[0].kind == "cyclic" else [1]
        if [curve.block for curve in blocks] != expected:
            raise ReleaseBuildError(f"{sheet}: unexpected set of blocks")
        for name in ("candidate_key", "reported_sample", "reported_confining_pressure"):
            if any(curve.notes.get(name) != blocks[0].notes.get(name) for curve in blocks):
                raise ReleaseBuildError(f"{sheet}: blocks disagree on {name}")
        # An unmatched curve used its own ID as a placeholder sample, so blocks had several.
        samples = {curve.experiment["sample_id"] for curve in blocks}
        if len(samples) > 1 and samples != {curve.id for curve in blocks}:
            raise ReleaseBuildError(f"{sheet}: blocks refer to different samples")
    return list(sheets.values())


def _check_boundaries(blocks: list[_Curve], report: dict) -> None:
    for before, after in pairwise(blocks):
        report["blockBoundaries"]["checked"] += 1
        place = {"sheet": before.sheet, "blocks": [before.block, after.block]}
        if not before.pairs or not after.pairs:
            report["blockBoundaries"]["exceptions"].append(place | {"reason": "empty_block"})
            continue
        # A drainage block turns at the highest pressure, an imbibition block at the lowest.
        turn = -1 if before.block % 2 else 0
        (left, left_saturation), (right, right_saturation) = before.pairs[turn], after.pairs[turn]
        if abs(left - right) > 1e-6 * max(left, right):
            report["blockBoundaries"]["exceptions"].append(
                place | {"reason": "pressure", "pressuresPa": [left, right]}
            )
        elif abs(left_saturation - right_saturation) > DOUBLE_READING_TOLERANCE + _EPSILON:
            report["blockBoundaries"]["exceptions"].append(
                place | {"reason": "saturation",
                         "saturations": [left_saturation, right_saturation]}
            )


def _step_order(blocks: list[_Curve]) -> dict[str, dict[int, int]]:
    """Number the steps of a cyclic test in the order in which pressure was changed."""
    order, position = {}, 0
    for curve in blocks:
        if any(b <= a for a, b in pairwise(curve.pressures.values())):
            raise ReleaseBuildError(f"{curve.locator}: pressures do not rise down the sheet")
        steps = sorted({row["step_index"] for row in curve.rows}, reverse=curve.block % 2 == 0)
        order[curve.id] = {step: position + i for i, step in enumerate(steps)}
        position += len(steps)
    return order


def _condition(test: _Curve, sample: str) -> PublicRow | None:
    text = test.notes.get("reported_confining_pressure")
    if not text:
        return None
    match = _CONFINING.match(text)
    if not match:
        raise ReleaseBuildError(f"{test.sheet}: unsupported confining pressure {text!r}")
    return {
        "dataset_id": test.experiment["dataset_id"], "version": TARGET.version,
        "sample_id": sample, "experiment_id": test.id, "condition_set_id": test.kind,
        "condition_id": "net_confining_pressure", "kind_code": "effective_stress",
        "unit_code": "Pa", "value": float(match[1].replace(",", "")) * PSI_TO_PA,
        "pressure_reference": None, "fluid_id": None, "secondary_fluid_id": None,
        "original_value": match[1], "original_unit": "psi", "origin": "measured",
        "source_file_id": test.experiment["source_file_id"],
        "source_locator": f"{test.sheet}!A6", "description": text,
    }


def _restructure(blocks: list[_Curve], readings: dict[str, list[dict]]):
    first = blocks[0]
    cyclic = first.kind == "cyclic"
    order = _step_order(blocks) if cyclic else {}
    sample = first.experiment["sample_id"]
    notes = {name: value for name, value in first.notes.items() if name != "block"}
    if cyclic:
        notes["blocks"] = [
            {"experiment": curve.id, "locator": curve.locator,
             "cycle": (curve.block + 1) // 2, "branch": _branch(curve)}
            for curve in blocks
        ]
    notes["second_readings"] = [
        reading | ({"block": curve.block} if cyclic else {})
        for curve in blocks for reading in readings.get(curve.id, [])
    ]
    experiment = first.experiment | {
        "version": TARGET.version,
        "protocol_reference": _PROTOCOLS[first.kind],
        "description": json.dumps(notes, ensure_ascii=False, separators=(",", ":")),
    }
    results = []
    for curve in blocks:
        for row in curve.rows:
            changed = {"version": TARGET.version, "effective_condition_set_id": first.kind}
            if cyclic:
                changed |= {
                    "experiment_id": first.id, "sample_id": sample,
                    "step_index": order[curve.id][row["step_index"]],
                    "cycle_index": (curve.block + 1) // 2, "branch": _branch(curve),
                }
                if curve.block % 2 == 0:
                    changed["processing_reference"] = "; ".join(
                        filter(None, (row["processing_reference"], _REVERSED))
                    )
            results.append(row | changed)
    condition = _condition(first, sample)
    return experiment, results, [condition] if condition else []


def _branch(curve: _Curve) -> str:
    return "drainage" if curve.block % 2 else "imbibition"


def _repeated_sheets(details: list[_Curve]) -> list[dict]:
    """Different sheets with one and the same curve point to an error in the workbook."""
    return [
        {"sheets": [left.sheet, right.sheet], "labels": [left.label, right.label],
         "sharedSteps": result.shared}
        for left, right in combinations(details, 2)
        if left.sheet != right.sheet and (result := _compare(left, right)).telling
    ]


def _order(row: PublicRow) -> tuple:
    return row["experiment_id"], row["series_id"], row["step_index"], row["replicate_index"]


def _sizes(snapshot: PublicSnapshot) -> dict:
    curves = {
        (row["experiment_id"], row["cycle_index"], row["branch"])
        for row in snapshot.results if row["property_code"] in _CURVE
    }
    return {name: len(getattr(snapshot, name)) for name in SECTIONS} | {
        "capillaryExperiments": len({curve[0] for curve in curves}), "curves": len(curves),
    }


def build_release(
    snapshot: PublicSnapshot, expected: ExpectedInput = MESAVERDE_INPUT
) -> tuple[PublicSnapshot, dict]:
    """Return the restructured release and a report of every decision taken."""
    if snapshot.metadata.ref != expected.ref:
        raise ReleaseBuildError("The snapshot belongs to another release.")
    digest = snapshot_sha256(snapshot)
    if digest != expected.sha256:
        raise ReleaseBuildError(f"The snapshot differs from the reviewed one: {digest}")

    rows = defaultdict(list)
    for row in snapshot.results:
        rows[row["experiment_id"]].append(row)
    curves = [
        _Curve(experiment, rows[experiment["experiment_id"]])
        for experiment in snapshot.experiments if experiment["analysis_type"] == "micp"
    ]
    curves.sort(key=lambda curve: curve.id)
    details = [curve for curve in curves if curve.detailed]
    report = {
        "format": "geolab-release-build", "version": 1, "transform": TRANSFORM,
        "source": {"datasetId": expected.ref.dataset_id, "version": expected.ref.version,
                   "sha256": digest},
        "release": {"datasetId": TARGET.dataset_id, "version": TARGET.version},
        "before": _sizes(snapshot), "after": {},
        "secondReadings": Counter(), "unconfirmedSummaryCurves": [], "ambiguousReadings": [],
        "labelDifferences": [], "testTypeDifferences": [],
        "blockBoundaries": {"checked": 0, "exceptions": []},
        "repeatedSheets": _repeated_sheets(details), "sourceIssues": [],
        "confiningStressReported": 0, "mergedPlaceholderSamples": 0,
    }
    readings = _second_readings(curves, report)
    replaced = {reading["experiment"] for found in readings.values() for reading in found}

    capillary = {curve.id for curve in curves}
    experiments = [
        row | {"version": TARGET.version}
        for row in snapshot.experiments if row["experiment_id"] not in capillary
    ]
    results = [
        row | {"version": TARGET.version}
        for row in snapshot.results if row["experiment_id"] not in capillary
    ]
    conditions = [row | {"version": TARGET.version} for row in snapshot.conditions]
    for curve in curves:
        if not curve.detailed and curve.id not in replaced:
            experiments.append(curve.experiment | {"version": TARGET.version})
            results += [
                row | {"version": TARGET.version, "effective_condition_set_id": curve.kind}
                for row in curve.rows
            ]
    for blocks in _tests(details):
        _check_boundaries(blocks, report)
        report["sourceIssues"] += blocks[0].notes.get("issues") or []
        report["mergedPlaceholderSamples"] += (
            len({curve.experiment["sample_id"] for curve in blocks}) - 1
        )
        experiment, measured, condition = _restructure(blocks, readings)
        experiments.append(experiment)
        results += measured
        conditions += condition
        report["confiningStressReported"] += len(condition)

    unused = {curve.experiment["sample_id"] for curve in curves} - {
        row["sample_id"] for row in experiments
    }
    release = PublicSnapshot(
        metadata=replace(
            snapshot.metadata, ref=TARGET, published_at=NOT_PUBLISHED,
            # The linked archive holds the source release only.
            attribution=snapshot.metadata.attribution.split(" Download ZIP: ")[0],
        ),
        samples=tuple(
            row | {"version": TARGET.version}
            for row in sorted(snapshot.samples, key=lambda row: row["sample_id"])
            if row["sample_id"] not in unused
        ),
        experiments=tuple(sorted(experiments, key=lambda row: row["experiment_id"])),
        results=tuple(sorted(results, key=_order)),
        conditions=tuple(
            sorted(conditions, key=lambda row: (row["experiment_id"], row["condition_id"]))
        ),
        fluids=tuple(row | {"version": TARGET.version} for row in snapshot.fluids),
    )
    report["after"] = _sizes(release)
    report["secondReadings"] = dict(sorted(report["secondReadings"].items()))
    report["resultSha256"] = snapshot_sha256(release)
    return release, report


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build mesaverde-2009/paired-0.3 offline.")
    parser.add_argument("snapshot", type=Path, help="saved public snapshot of paired-0.2")
    parser.add_argument("--card", type=Path, help="reviewed card from datasets/cards")
    parser.add_argument("--out", type=Path, required=True, help="new directory for the results")
    options = parser.parse_args(arguments)
    try:
        source = load_public_release(SOURCE, read_saved_snapshot(options.snapshot))
        release, report = build_release(source)
        profile = describe_release(release)
        card = (
            read_card(json.loads(options.card.read_text(encoding="utf-8")), TARGET)
            if options.card else None
        )
        outputs = {
            "snapshot.json": json.dumps(saved_snapshot(release), ensure_ascii=False) + "\n",
            "report.json": json.dumps(report, ensure_ascii=False, indent=2) + "\n",
            "profile.json": json.dumps(
                {"profile": profile, "card": card}, ensure_ascii=False, indent=2
            ) + "\n",
            "publication.sql": release_sql(source, release, profile, card),
        }
        options.out.mkdir(parents=True)
        for name, text in outputs.items():
            (options.out / name).write_text(text, encoding="utf-8")
    except (OSError, ValueError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
