"""Reproducible descriptions of published releases, calculated from their public snapshot."""

import argparse
import json
import os
import sys
from collections import defaultdict
from collections.abc import Iterable
from importlib.resources import files
from itertools import combinations
from math import isfinite
from pathlib import Path
from statistics import median

from geolab.public_data import (
    SECTIONS,
    PublicRow,
    PublicSnapshot,
    ReleaseRef,
    load_public_release,
    supabase_public_request,
)

PROFILE_FORMAT = "geolab-dataset-profile"
CARD_FORMAT = "geolab-dataset-card"
VERSION = 1
_VOCABULARY = json.loads(
    files("geolab").joinpath("dataset-types-v1.json").read_text(encoding="utf-8")
)
TYPE_OF = {code: kind for kind, codes in _VOCABULARY["types"].items() for code in codes}
_TYPE_ORDER = list(_VOCABULARY["types"])
_USED_QUALITY = {"accepted", "unreviewed"}
_CURVE_PROPERTIES = {"capillary_pressure", "nmr_t2", "nmr_amplitude"}
_LOG_PROPERTIES = {code for code in TYPE_OF if code.endswith("permeability")} | {
    "capillary_pressure",
    "klinkenberg_b",
}
_KEY = (
    "type", "property", "unit", "method", "phase", "basis", "direction", "constituent",
    "pressureConvention", "pressurePhaseA", "pressurePhaseB", "origin", "shape",
)  # fmt: skip
_PERCENTILES = (10, 25, 50, 75, 90)
_MIN_PERCENTILE_VALUES = 5
_MAX_SUMMARY = 300
_MAX_TEXT = 1000


class ProfileError(ValueError):
    """The snapshot or card cannot be described without guessing."""


def percentile(ordered: list[float], percent: float) -> float:
    """Linear interpolation between order statistics. P10 has 10% of the values below it."""
    position = (len(ordered) - 1) * percent / 100
    low = int(position)
    high = min(low + 1, len(ordered) - 1)
    return ordered[low] + (position - low) * (ordered[high] - ordered[low])


def _distinct(rows: Iterable[PublicRow], *names: str) -> int:
    return len({tuple(row.get(name) for name in names) for row in rows})


def _saturation_type(properties: set[str]) -> str:
    present = {TYPE_OF[code] for code in properties if code != "saturation"}
    return next((kind for kind in _VOCABULARY["saturationAxisOf"] if kind in present), "saturation")


def _conditions(rows: list[PublicRow], by_set: dict[tuple, list[PublicRow]]) -> list[dict]:
    values = defaultdict(list)
    measured = defaultdict(int)
    for row in rows:
        kinds = set()
        for item in by_set.get((row["experiment_id"], row.get("effective_condition_set_id")), ()):
            kind = (item["kind_code"], item["unit_code"], item.get("pressure_reference"))
            values[kind].append(item["value"])
            kinds.add(kind)
        for kind in kinds:
            measured[kind] += 1
    return [
        {
            "kind": kind,
            "unit": unit,
            "pressureReference": reference,
            "min": min(values[kind, unit, reference]),
            "max": max(values[kind, unit, reference]),
            "missing": len(rows) - measured[kind, unit, reference],
        }
        for kind, unit, reference in sorted(values, key=lambda key: [part or "" for part in key])
    ]


def _spread(rows: list[PublicRow], shape: str, property_code: str) -> dict | None:
    if not rows:
        return None
    ordered = sorted(row["value"] for row in rows)
    spread = {"min": ordered[0], "max": ordered[-1]}
    if shape == "scalar" and len(ordered) >= _MIN_PERCENTILE_VALUES:
        spread |= {f"p{percent}": percentile(ordered, percent) for percent in _PERCENTILES}
    if property_code in _LOG_PROPERTIES:
        spread["nonPositive"] = sum(value <= 0 for value in ordered)
    return spread


def _context(samples: tuple[PublicRow, ...]) -> dict:
    lithology = defaultdict(int)
    depths = defaultdict(list)
    for sample in samples:
        if sample.get("lithology"):
            lithology[sample["lithology"]] += 1
        if sample.get("depth_m") is not None:
            depths[sample.get("depth_reference")].append(sample["depth_m"])
    return {
        "lithology": [
            {"value": name, "samples": count}
            for name, count in sorted(lithology.items(), key=lambda item: (-item[1], item[0]))
        ],
        "depth": [
            {"reference": key, "min": min(found), "max": max(found), "samples": len(found)}
            for key, found in sorted(depths.items(), key=lambda item: item[0] or "")
        ],
        "missing": {
            "well": sum(not sample.get("well_id") for sample in samples),
            "depth": sum(sample.get("depth_m") is None for sample in samples),
            "lithology": sum(not sample.get("lithology") for sample in samples),
        },
    }


def _curves(rows: list[PublicRow]) -> list[int]:
    points = defaultdict(int)
    for row in rows:
        names = ("experiment_id", "series_id", "cycle_index", "branch", "replicate_index")
        points[tuple(row.get(name) for name in names)] += 1
    return list(points.values())


def describe_release(snapshot: PublicSnapshot) -> dict:
    """Summarize contents by comparable measurement group without altering any value."""
    wells = {sample["sample_id"]: sample.get("well_id") for sample in snapshot.samples}
    properties = defaultdict(set)
    steps = defaultdict(set)
    for row in snapshot.results:
        code, value = row.get("property_code"), row.get("value")
        if code not in TYPE_OF:
            raise ProfileError(f"Property {code!r} is missing from the dataset type vocabulary.")
        if type(value) not in (int, float) or not isfinite(value):
            raise ProfileError(f"A {code} measurement has no finite value.")
        if row.get("sample_id") not in wells:
            raise ProfileError(f"A {code} measurement refers to an unknown sample.")
        properties[row["experiment_id"]].add(code)
        steps[row["experiment_id"]].add(row["step_id"])

    groups = defaultdict(list)
    for row in snapshot.results:
        code, experiment = row["property_code"], row["experiment_id"]
        # The same rule keeps these rows out of scalar pairs in Studio's scientificQuery.ts.
        curve = (
            len(steps[experiment]) > 1
            or row.get("cycle_index") is not None
            or row.get("branch") in ("drainage", "imbibition")
            or code in _CURVE_PROPERTIES
        )
        kind = _saturation_type(properties[experiment]) if code == "saturation" else TYPE_OF[code]
        key = (
            kind, code, row.get("unit_code"), row.get("method_code"), row.get("phase"),
            row.get("saturation_basis") or row.get("porosity_basis"), row.get("direction"),
            row.get("constituent"), row.get("pressure_convention"), row.get("pressure_phase_a"),
            row.get("pressure_phase_b"), row.get("origin"), "curve" if curve else "scalar",
        )  # fmt: skip
        groups[key].append(row)

    by_set = defaultdict(list)
    for item in snapshot.conditions:
        by_set[item["experiment_id"], item["condition_set_id"]].append(item)

    described = []
    scalar_samples = defaultdict(set)
    for key in sorted(
        groups, key=lambda key: (_TYPE_ORDER.index(key[0]), *(part or "" for part in key[1:]))
    ):
        rows = groups[key]
        used = [row for row in rows if row.get("quality_flag") in _USED_QUALITY]
        group = dict(zip(_KEY, key, strict=True))
        counts = {
            "samples": _distinct(used, "sample_id"),
            "wells": len({wells[row["sample_id"]] for row in used} - {None, ""}),
            "experiments": _distinct(used, "experiment_id"),
            "values": len(used),
            "excluded": len(rows) - len(used),
        }
        spread = _spread(used, group["shape"], group["property"])
        if group["shape"] == "curve":
            curves = _curves(used)
            counts["curves"] = len(curves)
            if spread:
                spread["pointsPerCurve"] = median(curves)
        else:
            scalar_samples[group["property"]] |= {row["sample_id"] for row in used}
        described.append(
            group | {"counts": counts, "spread": spread, "conditions": _conditions(used, by_set)}
        )

    curve_keys = {
        (row["experiment_id"], row.get("cycle_index"), row.get("branch"), row["replicate_index"])
        for key, rows in groups.items()
        if key[-1] == "curve"
        for row in rows
        if row.get("quality_flag") in _USED_QUALITY
    }
    coverage = [
        {"properties": [left, right], "samples": len(scalar_samples[left] & scalar_samples[right])}
        for left, right in combinations(sorted(scalar_samples), 2)
    ]
    ref = snapshot.metadata.ref
    return {
        "format": PROFILE_FORMAT,
        "version": VERSION,
        "release": {"datasetId": ref.dataset_id, "version": ref.version},
        "sections": {name: len(getattr(snapshot, name)) for name in SECTIONS},
        "counts": {
            "samples": len(snapshot.samples),
            "wells": len(set(wells.values()) - {None, ""}),
            "experiments": len(snapshot.experiments),
            "values": len(snapshot.results),
            "curves": len(curve_keys),
            "excluded": sum(group["counts"]["excluded"] for group in described),
        },
        "context": _context(snapshot.samples),
        "groups": described,
        "coverage": [pair for pair in coverage if pair["samples"]],
    }


def read_card(value: object, ref: ReleaseRef) -> dict:
    """Validate an authored card. Quantities belong to the calculated profile, not here."""
    release = {"datasetId": ref.dataset_id, "version": ref.version}
    allowed = {"format", "version", "release", "summary", "region", "limitations", "report"}
    if (
        not isinstance(value, dict)
        or value.get("format") != CARD_FORMAT
        or value.get("version") != VERSION
        or value.get("release") != release
        or not set(value) <= allowed
        or "summary" not in value
    ):
        raise ProfileError("The dataset card has an unexpected format or release.")
    limits = {"summary": _MAX_SUMMARY, "region": _MAX_TEXT, "limitations": _MAX_TEXT}
    for name, limit in limits.items():
        texts = value.get(name)
        if name not in value:
            continue
        if (
            not isinstance(texts, dict)
            or "en" not in texts
            or not set(texts) <= {"en", "ru"}
            or any(
                not isinstance(text, str) or not text.strip() or len(text) > limit
                for text in texts.values()
            )
        ):
            raise ProfileError(f"The card's {name} needs English text up to {limit} characters.")
    report = value.get("report")
    if "report" in value and (not isinstance(report, str) or not report.startswith("https://")):
        raise ProfileError("The card's report must be an HTTPS link.")
    return value


def publication_sql(profile: dict, card: dict | None) -> str:
    """Render one reviewed description for the owner to apply after migration 007."""

    def quoted(value: str) -> str:
        return "'" + value.replace("'", "''") + "'"

    def document(value: dict | None) -> str:
        if value is None:
            return "null"
        return quoted(json.dumps(value, ensure_ascii=False, indent=1)) + "::jsonb"

    release = profile["release"]
    return (
        "begin;\nset local standard_conforming_strings = on;\n"
        "insert into public.geolab_public_dataset_profiles(dataset_id,version,profile,card)\n"
        f"values ({quoted(release['datasetId'])},{quoted(release['version'])},\n"
        f"{document(profile)},\n{document(card)})\n"
        "on conflict (dataset_id,version) do update\n"
        " set profile=excluded.profile,card=excluded.card;\ncommit;\n"
    )


def _fixture_request(path: Path):
    """Replay a saved public snapshot through the same validation as a live release."""
    fixture = json.loads(path.read_text(encoding="utf-8"))

    def request(view, params):
        if view.endswith("catalog"):
            return fixture["catalog"]
        pages = fixture["pages"]
        if "section" in params:
            numbers = params["page"].removeprefix("in.(").removesuffix(")").split(",")
            return [
                page
                for page in pages
                if page["section"] == params["section"].removeprefix("eq.")
                and str(page["page"]) in numbers
            ]
        return pages[int(params["offset"]) :]

    return request


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Describe one published GeoLab release.")
    parser.add_argument("dataset_id")
    parser.add_argument("version")
    parser.add_argument("--card", type=Path, help="reviewed card from datasets/cards")
    parser.add_argument("--snapshot", type=Path, help="saved snapshot instead of the live service")
    parser.add_argument("--sql", action="store_true", help="write a publication script, not JSON")
    parser.add_argument("--out", type=Path, required=True)
    options = parser.parse_args(arguments)
    try:
        ref = ReleaseRef(options.dataset_id, options.version)
        request = (
            _fixture_request(options.snapshot)
            if options.snapshot
            else supabase_public_request(
                os.environ.get("GEOLAB_SUPABASE_URL", ""),
                os.environ.get("GEOLAB_SUPABASE_PUBLISHABLE_KEY", ""),
            )
        )
        card = (
            read_card(json.loads(options.card.read_text(encoding="utf-8")), ref)
            if options.card
            else None
        )
        profile = describe_release(load_public_release(ref, request))
    except (OSError, ValueError) as error:
        print(error, file=sys.stderr)
        return 1
    text = (
        publication_sql(profile, card)
        if options.sql
        else json.dumps({"profile": profile, "card": card}, ensure_ascii=False, indent=2) + "\n"
    )
    options.out.write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
