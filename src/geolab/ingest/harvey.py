"""Build the Harvey 1, 3 and 4 core release from pinned local files.

The build never opens a network or a database. Reported values are converted to SI and kept
next to the original text and its place in the source. Nothing is averaged, filled in or
joined across laboratory programs.
"""

import argparse
import hashlib
import json
import math
import re
import sys
from collections import Counter, defaultdict
from collections.abc import Iterator
from importlib.resources import files
from io import BytesIO
from itertools import combinations, pairwise
from pathlib import Path
from zipfile import ZipFile

from geolab.dataset_profile import describe_release
from geolab.public_data import PAGE_SIZE, SECTIONS, PublicSnapshot, ReleaseMetadata, ReleaseRef
from geolab.well_logs import describe_logs, parse_las

MANIFEST = json.loads(
    files("geolab.ingest").joinpath("harvey-sources.json").read_text(encoding="utf-8")
)
MD = 9.869233e-16
PSI = 6894.757293168
UNITS = {
    "fraction": 1.0, "%": 0.01, "mD": MD, "g/cm3": 1000.0, "psi": PSI, "psia": PSI,
}  # fmt: skip
CANONICAL = {
    "porosity": "1", "absolute_permeability": "m2", "apparent_permeability": "m2",
    "effective_permeability": "m2", "relative_permeability": "1", "saturation": "1",
    "capillary_pressure": "Pa", "grain_density": "kg/m3", "mineral_mass_fraction": "1",
}  # fmt: skip
# Programs number their plugs independently: 9 and 9A are different samples.
GEOTECH, CORELAB, SCAL2018 = "geotech-2012", "corelab-2016", "corelab-2018"
DEPTH_TOLERANCE = 0.011
LINK_DISTANCE = 0.15
PRESSURE_SLIP = 0.01
_MISSING = {"", "-", "nd", "na"}
_NUMBER = r"-?\d[\d,]*\.?\d*(?:E[+-]?\d+)?"


class HarveyBuildError(ValueError):
    """A source file or table is not the reviewed one."""


# Source files


def open_sources(folder: Path, manifest: dict = MANIFEST) -> dict[str, bytes]:
    """Read the listed members after every archive has matched its pinned checksum."""
    paths = {}
    for document in manifest["documents"]:
        path = folder / document["file_name"]
        if not path.is_file():
            raise HarveyBuildError(f"{path.name} is missing. Download it from {document['url']}")
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        if digest != document["sha256"]:
            raise HarveyBuildError(f"{path.name} differs from the reviewed file: {digest}")
        paths[path] = document["members"]
    contents = {}
    for path, members in paths.items():
        with ZipFile(path) as archive:
            for key, name in members.items():
                contents[key] = archive.read(name)
    return contents


def read_xlsx(content: bytes) -> dict[str, dict[str, object]]:
    from openpyxl import load_workbook

    book = load_workbook(BytesIO(content), data_only=True, read_only=False)
    return {
        sheet.title: {
            cell.coordinate: cell.value for row in sheet for cell in row if cell.value is not None
        }
        for sheet in book.worksheets
    }


def read_xls(content: bytes) -> dict[str, dict[str, object]]:
    from xlrd import open_workbook
    from xlrd.formula import cellname

    return {
        sheet.name: {
            cellname(row, column): value
            for row in range(sheet.nrows)
            for column, value in enumerate(sheet.row_values(row))
            if value != ""
        }
        for sheet in open_workbook(file_contents=content).sheets()
    }


def read_pdf(content: bytes) -> list[str]:
    from pypdf import PdfReader

    return [page.extract_text() for page in PdfReader(BytesIO(content)).pages]


# Release under construction


def _number(raw: object) -> float | None:
    """Return a number, or None for the source's own marks of a missing value."""
    if isinstance(raw, int | float) and not isinstance(raw, bool):
        value = float(raw)
    else:
        text = str(raw if raw is not None else "").strip()
        if text.lower() in _MISSING:
            return None
        value = float(text.replace(",", ""))
    if not math.isfinite(value):
        raise HarveyBuildError(f"Nonfinite value {raw!r}")
    return value


def _label(raw: object) -> str:
    text = str(raw).strip()
    return re.sub(r"\.0$", "", text)


def _key(raw: object) -> str:
    """PSH 7, PSH-7, PSH#7 and PSH7 are spellings of one number in Core Laboratories files."""
    return re.sub(r"[\s#-]", "", _label(raw)).upper()


class _Builder:
    def __init__(self, manifest: dict):
        self.ref = {"dataset_id": manifest["dataset_id"], "version": manifest["release"]}
        self.rows = {name: [] for name in SECTIONS}
        self.samples = {}
        self.issues = []
        self.missing = Counter()

    def issue(self, kind: str, locator: str, **details) -> None:
        self.issues.append({"issue": kind, "locator": locator} | details)

    def sample(
        self, program: str, well: str, number: object, depth: float, file: str, locator: str,
        unit: str | None = None,
    ) -> str:  # fmt: skip
        if program == GEOTECH:
            # Plug 1H, endtrim H1_001 and offcut H1-001 share the plug number of one program.
            key = re.match(r"(?:H1[_-]0*)?(\d+)", str(number).strip())[1]
        else:
            key = _key(number)
        name = f"{well.lower()}:{program}:{key}"
        known = self.samples.get(name)
        if known and abs(known["depth_m"] - depth) > DEPTH_TOLERANCE:
            self.issue("depth_differs", locator, sample=name, depths=[known["depth_m"], depth])
            name = f"{name}@{depth:g}"
            known = self.samples.get(name)
        if not known:
            self.samples[name] = known = self.ref | {
                "sample_id": name, "original_sample_label": _label(number),
                "sample_type": "core plug", "well_id": well, "field_id": None, "depth_m": depth,
                "depth_reference": "reported depth, datum not stated", "lithology": None,
                "description": None, "source_file_id": file, "source_locator": locator,
            }  # fmt: skip
        if unit and not known["description"]:
            known["description"] = f"Reported unit: {unit} (preliminary stratigraphy)"
        return name

    def experiment(
        self, sample: str, name: str, kind: str, file: str, locator: str, laboratory: str,
        protocol: str, comment: str | None = None,
    ) -> "_Experiment":  # fmt: skip
        identifier = f"{sample}:{name}"
        if any(row["experiment_id"] == identifier for row in self.rows["experiments"][-400:]):
            raise HarveyBuildError(f"{locator}: experiment {identifier} is repeated")
        self.rows["experiments"].append(self.ref | {
            "sample_id": sample, "experiment_id": identifier, "analysis_type": kind,
            "laboratory": laboratory, "instrument_name": None, "instrument_model": None,
            "performed_on": None, "protocol_reference": protocol, "sample_preparation": None,
            "description": comment, "source_file_id": file, "source_locator": locator,
        })  # fmt: skip
        return _Experiment(self, sample, identifier, file)


class _Experiment:
    def __init__(self, builder: _Builder, sample: str, identifier: str, file: str):
        self.builder, self.file = builder, file
        self.link = builder.ref | {"sample_id": sample, "experiment_id": identifier}
        self.has_conditions = False

    def condition(self, kind: str, raw: object, unit: str, locator: str) -> None:
        value = _number(raw)
        canonical, reference = "Pa", None
        if kind == "temperature":
            canonical = "K"
            value = value + 273.15 if unit == "degC" else (value - 32) / 1.8 + 273.15
        else:
            value *= UNITS[unit]
            reference = None if kind == "effective_stress" else "unknown"
        self.has_conditions = True
        self.builder.rows["conditions"].append(self.link | {
            "condition_set_id": "test", "condition_id": kind, "kind_code": kind,
            "unit_code": canonical, "value": value, "pressure_reference": reference,
            "fluid_id": None, "secondary_fluid_id": None, "original_value": str(raw),
            "original_unit": unit, "origin": "measured", "source_file_id": self.file,
            "source_locator": locator, "description": None,
        })  # fmt: skip

    def fluids(self, *fluids: tuple[str, str, str, str]) -> None:
        self.has_conditions = True
        for identifier, phase, name, role in fluids:
            self.builder.rows["fluids"].append(self.link | {
                "condition_set_id": "test", "fluid_id": identifier, "phase": phase,
                "fluid_name": name, "wetting_role": role, "composition_notes": None,
            })  # fmt: skip

    def value(
        self, code: str, raw: object, unit: str, locator: str, *, method: str = "unknown",
        step: int = 0, branch: str = "unknown", series: str | None = None, note: str | None = None,
        quality: str = "unreviewed", **semantics,
    ) -> bool:  # fmt: skip
        """Record a reported value. A missing one is counted and never becomes zero."""
        text = str(raw if raw is not None else "").strip()
        if text.startswith("<"):
            self.builder.missing[f"{self.file}:{code}:below_limit"] += 1
            return False
        reported = _number(raw)
        if reported is None:
            self.builder.missing[f"{self.file}:{code}:not_reported"] += 1
            return False
        value = reported * UNITS[unit]
        fraction = code in ("porosity", "saturation", "mineral_mass_fraction")
        if value < 0 or (fraction and value > 1):
            self.builder.issue("out_of_range", locator, property=code, original=text)
            return False
        defaults = {
            "phase": None, "constituent": None, "direction": None,
            "saturation_basis": "total" if code == "saturation" else None,
            "porosity_basis": "unknown" if code == "porosity" else None,
            "pressure_phase_a": None, "pressure_phase_b": None, "pressure_convention": None,
        }  # fmt: skip
        self.builder.rows["results"].append(self.link | defaults | {
            "series_id": series or code, "step_id": str(step), "replicate_index": 0,
            "property_code": code, "unit_code": CANONICAL[code], "method_code": method,
            "step_index": step, "cycle_index": None, "branch": branch, "elapsed_seconds": None,
            "observed_at": None,
            "effective_condition_set_id": "test" if self.has_conditions else None,
            "value": value, "uncertainty": None, "uncertainty_kind": None, "origin": "measured",
            "quality_flag": quality, "original_value": text, "original_unit": unit,
            "source_file_id": self.file, "source_locator": locator, "processing_reference": note,
        } | semantics)  # fmt: skip
        return True


def _expect(cells: dict, place: str, expected: dict[str, str]) -> None:
    for cell, text in expected.items():
        found = re.sub(r"\s+", " ", str(cells.get(cell, ""))).strip()
        if found != text:
            raise HarveyBuildError(f"{place}!{cell}: expected {text!r}, found {found!r}")


def _rows(cells: dict) -> Iterator[int]:
    yield from sorted({int(re.sub(r"\D", "", name)) for name in cells})


# Plug properties


def _plug_state(
    build: _Builder, sample: str, name: str, file: str, place: str, laboratory: str,
    protocol: str, comment: str | None, stress: tuple[str, object], values: list[tuple],
) -> None:  # fmt: skip
    """One stress state of a plug: values are (property, raw, unit, cell, method, series)."""
    if all(raw is None for _, raw, *_ in values):
        return
    present = [item for item in values if not _absent(item[1])]
    if not present:
        for code, *_ in values:
            build.missing[f"{file}:{code}:not_reported"] += 1
        return
    experiment = build.experiment(
        sample, name, "core_properties", file, f"{place}!{present[0][3]}", laboratory, protocol,
        comment,
    )
    experiment.condition(stress[0], stress[1], "psi", place)
    by_code = {code: _plain(raw) for code, raw, *_ in values}
    kinf, kair = (by_code.get(f"{k}_permeability") for k in ("absolute", "apparent"))
    suspect = kinf is not None and kair is not None and kair < kinf
    if suspect:
        build.issue("gas_permeability_below_klinkenberg", f"{place}!{present[0][3]}",
                    sample=sample, kinf=kinf, kair=kair)  # fmt: skip
    for code, raw, unit, cell, method, series in values:
        flag = "suspect" if suspect and code.endswith("permeability") else "unreviewed"
        experiment.value(code, raw, unit, f"{place}!{cell}", method=method, series=series,
                         quality=flag)  # fmt: skip


def _absent(raw: object) -> bool:
    return raw is None or str(raw).strip().lower() in _MISSING


def _plain(raw: object) -> float | None:
    return None if _absent(raw) or str(raw).strip().startswith("<") else _number(raw)


def _density(build, sample, file, place, cell, raw, laboratory, protocol, name="grain-density"):
    if _absent(raw):
        build.missing[f"{file}:grain_density:not_reported"] += 1
        return
    experiment = build.experiment(
        sample, name, "core_properties", file, f"{place}!{cell}", laboratory, protocol
    )
    experiment.value("grain_density", raw, "g/cm3", f"{place}!{cell}")


def harvey1_plugs(build: _Builder, sheets: dict) -> None:
    file, (name, cells) = "h1-plugs", next(iter(sheets.items()))
    _expect(cells, name, {
        "B5": "Harvey-1", "A10": "Plug ID", "B11": "(m)", "C10": "Grain Density", "C11": "(g/cc)",
        "D10": "Porosity 800", "D11": "(%)", "E10": "Permeability 800", "E11": "(mD)",
        "F10": "Porosity 4300", "F11": "(%)", "G10": "Permeability 4300", "G11": "(mD)",
    })  # fmt: skip
    lab, protocol = "Geotech", "Plug properties, job CA02121. Gas correction is not stated"
    for row in _rows(cells):
        if row < 12 or f"A{row}" not in cells:
            continue
        sample = build.sample(GEOTECH, "Harvey-1", cells[f"A{row}"], _number(cells[f"B{row}"]),
                              file, f"{name}!A{row}")  # fmt: skip
        comment = cells.get(f"H{row}")
        _density(build, sample, file, name, f"C{row}", cells.get(f"C{row}"), lab, protocol)
        for stress, porosity, permeability in ((800, "D", "E"), (4300, "F", "G")):
            _plug_state(
                build, sample, f"plug-{stress}psi", file, name, lab, protocol, comment,
                ("confining_pressure", stress),
                [("porosity", cells.get(f"{porosity}{row}"), "%", f"{porosity}{row}", "unknown",
                  None),
                 ("apparent_permeability", cells.get(f"{permeability}{row}"), "mD",
                  f"{permeability}{row}", "unknown", None)],
            )  # fmt: skip


def corelab_plugs(build: _Builder, sheets: dict, file: str, well: str, job: str) -> None:
    protocol = f"Routine core analysis {job}, CMS-300 unsteady-state gas permeability"
    lab = "Core Laboratories Australia"
    tables = [(name, cells) for name, cells in sheets.items() if re.match(r"H\d - kphi ", name)]
    if len(tables) != 2:
        raise HarveyBuildError(f"{file}: expected two plug tables")
    for name, cells in tables:
        _expect(cells, name, {
            "A12": "SAMPLE", "B13": "DEPTH", "B14": "(m)", "C11": "CONFINING STRESS (800psi)",
            "C13": "Kinf", "C14": "(md)", "D13": "Kair", "E13": "POROSITY", "E14": "(%)",
            "F13": "Kinf", "G13": "Kair", "H13": "POROSITY", "H14": "(%)", "I14": "(md)",
            "J13": "DENSITY", "J14": "(g/cc)",
        })  # fmt: skip
        if re.sub(r"\s", "", cells["A8"]) != f"Well:{well}":
            raise HarveyBuildError(f"{name}!A8: unexpected well {cells['A8']!r}")
        overburden = re.fullmatch(r"CONFINING STRESS \((\d+)psi\)", cells["F11"])
        if not overburden:
            raise HarveyBuildError(f"{name}!F11: unexpected stress heading")
        unit = f"{name.split()[-1]} Member"
        for row in _rows(cells):
            if row < 15 or _absent(cells.get(f"B{row}")):
                continue
            sample = build.sample(CORELAB, well, cells[f"A{row}"], _number(cells[f"B{row}"]),
                                  file, f"{name}!A{row}", unit)  # fmt: skip
            comment = str(cells.get(f"K{row}") or "").strip() or None
            _density(build, sample, file, name, f"J{row}", cells.get(f"J{row}"), lab, protocol)
            for stress, (kinf, kair, phi) in ((800, "CDE"), (int(overburden[1]), "FGH")):
                _plug_state(
                    build, sample, f"plug-{stress}psi", file, name, lab, protocol, comment,
                    ("confining_pressure", stress),
                    [("absolute_permeability", cells.get(f"{kinf}{row}"), "mD", f"{kinf}{row}",
                      "klinkenberg_extrapolation", None),
                     ("apparent_permeability", cells.get(f"{kair}{row}"), "mD", f"{kair}{row}",
                      "unknown", None),
                     ("porosity", cells.get(f"{phi}{row}"), "%", f"{phi}{row}", "unknown", None)],
                )  # fmt: skip
            if f"I{row}" in cells and not _absent(cells[f"I{row}"]):
                _brine(build, sample, "brine", file, f"{name}!I{row}", cells[f"I{row}"], lab,
                       f"Permeability to simulated brine, {job}")  # fmt: skip
        _check_table_size(build, file, name, cells)
    brine = next(cells for name, cells in sheets.items() if "Kw brine" in name)
    place = next(name for name in sheets if "Kw brine" in name)
    for row in _rows(brine):
        depth, value = brine.get(f"C{row}"), brine.get(f"D{row}")
        if not isinstance(depth, int | float):
            continue
        sample = build.sample(CORELAB, well, brine[f"B{row}"], float(depth), file,
                              f"{place}!B{row}", brine[f"A{row}"].strip())  # fmt: skip
        if "psi" in str(brine.get(f"E{row}")) or not _absent(brine.get(f"E{row}")):
            build.missing[f"{file}:co2_threshold_pressure:no_property_in_model"] += 1
        if value == "No flow":
            build.missing[f"{file}:effective_permeability:no_flow"] += 1
        else:
            _brine(build, sample, "brine-fresh", file, f"{place}!D{row}", value, lab,
                   f"Fresh-state permeability to simulated brine, {job}")  # fmt: skip


def _check_table_size(build: _Builder, file: str, name: str, cells: dict) -> None:
    labels = sum(
        1 for row in _rows(cells) if row >= 15 and not _absent(cells.get(f"B{row}"))
    )
    build.missing[f"{file}:{name}:plug_rows"] = labels


def _brine(build, sample, name, file, locator, raw, lab, protocol, stress=None, celsius=None):
    experiment = build.experiment(sample, name, "brine_permeability", file, locator, lab, protocol)
    if stress is not None:
        experiment.condition("effective_stress", stress, "psi", locator)
    if celsius is not None:
        experiment.condition("temperature", celsius, "degC", locator)
    experiment.value("effective_permeability", raw, "mD", locator, method="liquid_steady_state",
                     phase="water", note="Single-phase flow of brine")  # fmt: skip


def scal2018_plugs(build: _Builder, sheets: dict) -> None:
    file, name = "scal2018-base", "Pre-Test Kphi"
    cells = sheets[name]
    _expect(cells, name, {
        "D8": "At Ambient (800 psi)", "G8": "At Net Overburden Pressure (NOBP)", "D10": "Kinf",
        "D11": "(md)", "E10": "Kair", "F10": "(%)", "G10": "(psi)", "H10": "Kinf", "I10": "Kair",
        "J10": "SS", "J11": "Kair", "K10": "(%)", "L11": "(g/cc)",
    })  # fmt: skip
    lab, protocol = "Core Laboratories Houston", "Pre-test plug properties, HOU-1703703"
    well = ""
    for row in _rows(cells):
        heading = re.fullmatch(r"Well : DMP (Harvey-\d)\s*", str(cells.get(f"A{row}", "")))
        if heading:
            well = heading[1]
        if row < 14 or f"C{row}" not in cells:
            continue
        sample = build.sample(SCAL2018, well, cells[f"B{row}"], _number(cells[f"C{row}"]), file,
                              f"{name}!B{row}", cells[f"A{row}"].strip())  # fmt: skip
        _density(build, sample, file, name, f"L{row}", cells.get(f"L{row}"), lab, protocol)
        for stress, columns in ((800, "DEF"), (_number(cells[f"G{row}"]), "HIK")):
            kinf, kair, phi = (f"{column}{row}" for column in columns)
            values = [
                ("absolute_permeability", cells.get(kinf), "mD", kinf,
                 "klinkenberg_extrapolation", None),
                ("apparent_permeability", cells.get(kair), "mD", kair, "unknown", None),
                ("porosity", cells.get(phi), "%", phi, "unknown", None),
            ]  # fmt: skip
            if stress != 800:
                steady = f"J{row}"
                values.append(("apparent_permeability", cells.get(steady), "mD", steady,
                               "gas_steady_state", "steady_gas_permeability"))  # fmt: skip
            _plug_state(build, sample, f"plug-{stress:g}psi", file, name, lab, protocol, None,
                        ("effective_stress", stress), values)  # fmt: skip


# Relative permeability

_FLUIDS = (
    ("co2", "supercritical", "Supercritical CO2", "unknown"),
    ("brine", "water", "Synthetic formation brine", "unknown"),
)
_NORMALIZED = "Relative to the specific permeability to brine"
_DIRECTION = {
    "drainage": "CO2 displacing water, labelled drainage. The source does not state wettability",
    "imbibition": "Water displacing CO2, labelled imbibition. The source does not state wettability",
}


def _two_phase(build, sample, name, file, locator, lab, protocol, stress, celsius, pore=None):
    experiment = build.experiment(
        sample, name, "relative_permeability", file, locator, lab, protocol
    )
    experiment.condition("effective_stress", stress, "psi", locator)
    experiment.condition("temperature", celsius, "degC", locator)
    if pore is not None:
        experiment.condition("pore_pressure", pore, "psi", locator)
    experiment.fluids(*_FLUIDS)
    return experiment


def _steady_branch(
    build: _Builder, experiment: _Experiment, branch: str, points: list[tuple], start: int
) -> int:
    """Points are (locator, CO2 saturation, CO2 permeability, water permeability)."""
    note = f"{_NORMALIZED}. {_DIRECTION[branch]}"
    saturations = [_number(point[1]) for point in points]
    rising = all(b > a for a, b in pairwise(saturations))
    falling = all(b < a for a, b in pairwise(saturations))
    if not (rising if branch == "drainage" else falling):
        raise HarveyBuildError(f"{points[0][0]}: saturation does not follow the displacement")
    for step, (locator, saturation, gas, water) in enumerate(points, start):
        experiment.value("saturation", saturation, "fraction", locator, step=step, branch=branch,
                         phase="supercritical", series="co2_saturation", note=note)  # fmt: skip
        for phase, raw in (("supercritical", gas), ("water", water)):
            experiment.value("relative_permeability", raw, "fraction", locator, step=step,
                             branch=branch, phase=phase, series=f"kr_{phase}",
                             note=note)  # fmt: skip
    return start + len(points)


def steady_state_2018(build: _Builder, sheets: dict) -> None:
    file, lab = "scal2018-ss", "Core Laboratories Houston"
    names = [name for name in sheets if name.endswith("KgKw-KwKg")]
    if len(names) != 6:
        raise HarveyBuildError(f"{file}: expected six samples, found {len(names)}")
    for name in names:
        cells = sheets[name]
        _expect(cells, name, {
            "A18": "Saturation,", "A19": "fraction Vp", "A17": "CO2", "D18": "to CO2*,",
            "E18": "to Water*,", "A21": "CO2 Displacing Water", "A31": "Water Displacing CO2",
            "E11": "Klinkenberg Permeability, md :", "A50": "* " + _NORMALIZED.replace(
                "specific permeability to brine", "Specific Permeability to Brine"),
        })  # fmt: skip
        test = re.search(r"Stress :\s*(\d+) psi\s+Temperature :\s*(\d+)\s*°C", cells["A7"])
        well = next(cells[c] for c in ("B10", "B12") if c in cells).replace("DMP ", "").strip()
        sample = build.sample(SCAL2018, well, cells["F9"], _number(cells["F10"]), file,
                              f"{name}!F9")  # fmt: skip
        protocol = "Steady-state CO2-water relative permeability with X-ray saturation, HOU-1703703"
        _brine(build, sample, "brine-before-steady", file, f"{name}!F14", cells["F14"], lab,
               f"Specific permeability to brine before the test. {protocol}", test[1], test[2])  # fmt: skip
        experiment = _two_phase(build, sample, "steady-state", file, f"{name}!A23:E39", lab,
                                protocol, test[1], test[2])  # fmt: skip
        step = 0
        for branch, rows in (("drainage", range(23, 30)), ("imbibition", range(33, 40))):
            points = [
                (f"{name}!A{row}", *(cells.get(f"{column}{row}") for column in "ADE"))
                for row in rows
            ]
            step = _steady_branch(build, experiment, branch, points, step)


def _end_points(
    build: _Builder, experiment: _Experiment, locators: tuple[str, str], drain: tuple,
    imbibe: tuple, brine: float,
) -> None:  # fmt: skip
    """Each tuple is (saturation, effective permeability, relative permeability)."""
    parts = (("drainage", "water", "supercritical", drain, locators[0]),
             ("imbibition", "supercritical", "water", imbibe, locators[1]))  # fmt: skip
    for step, (branch, saturated, flowing, values, locator) in enumerate(parts):
        saturation, effective, relative = values
        note = f"End point only. {_NORMALIZED}. {_DIRECTION[branch]}"
        experiment.value("saturation", saturation, "fraction", locator, step=step, branch=branch,
                         phase=saturated, series=f"saturation_{saturated}", note=note)  # fmt: skip
        experiment.value("effective_permeability", effective, "mD", locator, step=step,
                         branch=branch, phase=flowing, series=f"k_{flowing}", note=note)  # fmt: skip
        experiment.value("relative_permeability", relative, "fraction", locator, step=step,
                         branch=branch, phase=flowing, series=f"kr_{flowing}", note=note)  # fmt: skip
        ratio = _number(effective) / brine
        if abs(ratio - _number(relative)) > 0.02 * ratio:
            build.issue("relative_permeability_differs_from_ratio", locator,
                        ratio=ratio, reported=_number(relative))  # fmt: skip


def unsteady_state_2018(build: _Builder, sheets: dict, base: dict) -> None:
    """End points. The table says "various" conditions, so stress comes from the plug table."""
    file, lab = "scal2018-uss", "Core Laboratories Houston"
    drain, imbibe = sheets["USSKCO2Kw"], sheets["USSKwKCO2"]
    for name, cells, column in (("USSKCO2Kw", drain, "H"), ("USSKwKCO2", imbibe, "H")):
        _expect(cells, name, {f"{column}14": "millidarcies", "I14": "fraction",
                              "G14": "pore space", "B14": "meters"})  # fmt: skip
    _expect(drain, "USSKCO2Kw", {"F13": "to Brine,", "G11": "Water", "H13": "to CO2,"})
    _expect(imbibe, "USSKwKCO2", {"F13": "to CO2,", "G11": "CO2", "H13": "to Water,"})
    stress = {_label(base[f"B{row}"]): base.get(f"G{row}") for row in _rows(base)
              if f"C{row}" in base and row >= 14}  # fmt: skip
    protocol = "Unsteady-state CO2-water relative permeability end points, HOU-1703703"
    well = ""
    for row in _rows(drain):
        heading = re.match(r"Well :\s+DMP (Harvey-\d)", str(drain.get(f"A{row}", "")))
        well = heading[1] if heading else well
        if row < 16 or f"B{row}" not in drain:
            continue
        if (drain[f"A{row}"], drain[f"B{row}"]) != (imbibe.get(f"A{row}"), imbibe.get(f"B{row}")):
            raise HarveyBuildError(f"USSKwKCO2!A{row}: the two tables list different samples")
        number, places = drain[f"A{row}"], (f"USSKCO2Kw!A{row}", f"USSKwKCO2!A{row}")
        sample = build.sample(SCAL2018, well, number, _number(drain[f"B{row}"]), file, places[0])
        net = stress[_label(number)]
        _brine(build, sample, "brine-before-unsteady", file, f"USSKCO2Kw!F{row}",
               drain[f"F{row}"], lab, f"Specific permeability to brine. {protocol}", net)  # fmt: skip
        experiment = build.experiment(
            sample, "unsteady-state", "relative_permeability", file, places[0], lab, protocol,
            "Test temperature varies between samples and is not in the table",
        )
        experiment.condition("effective_stress", net, "psi", places[0])
        experiment.fluids(*_FLUIDS)
        _end_points(
            build, experiment, places,
            tuple(drain[f"{column}{row}"] for column in "GHI"),
            tuple(imbibe[f"{column}{row}"] for column in "GHI"), _number(drain[f"F{row}"]),
        )  # fmt: skip


def _page(pages: list[str], *marks: str) -> Iterator[tuple[int, str]]:
    for number, text in enumerate(pages, 1):
        flat = re.sub(r"\s+", " ", text)
        if all(mark in flat for mark in marks):
            yield number, text


def relative_permeability_2016(build: _Builder, pages: list[str]) -> None:
    file, lab = "scal2016", "Core Laboratories Australia"
    protocol = "CO2-brine relative permeability, HOU-150878"
    found = 0
    for number, text in _page(pages, "CO2 Displacing Brine", "fraction Vp"):
        found += 1
        place = f"page {number}"
        field = {
            name: re.search(pattern, text)[1]
            for name, pattern in {
                "sample": r"Sample Number:\s*(\S+)", "depth": r"Sample Depth, meters:\s*(\S+)",
                "well": r"Well: DMP (Harvey-\d)", "stress": r"Confining Stress:\s*(\d+) psi",
                "celsius": r"Temperature:\s*([\d.]+)°C",
                "brine": r"Specific Permeability to Brine, md:\s*(\S+)",
            }.items()
        }  # fmt: skip
        sample = build.sample(CORELAB, field["well"], field["sample"], float(field["depth"]), file,
                              place)  # fmt: skip
        _brine(build, sample, "brine-before-steady", file, place, field["brine"], lab,
               f"Specific permeability to brine before the test. {protocol}", field["stress"],
               field["celsius"])  # fmt: skip
        experiment = _two_phase(build, sample, "steady-state", file, place, lab,
                                f"Steady-state {protocol}", field["stress"],
                                field["celsius"])  # fmt: skip
        step = 0
        body = text.split("CO2 Displacing Brine")[1].split("* Relative")[0]
        for branch, block in zip(("drainage", "imbibition"), body.split("Brine Displacing CO2"),
                                 strict=True):  # fmt: skip
            table = [line.split() for line in block.splitlines() if line.strip()]
            if len(table) != 7 or any(len(row) != 5 for row in table):
                raise HarveyBuildError(f"{place}: unexpected {branch} table")
            points = [(f"{place}, {branch} row {i}", row[0], row[2], row[3])
                      for i, row in enumerate(table, 1)]  # fmt: skip
            step = _steady_branch(build, experiment, branch, points, step)
    if found != 1:
        raise HarveyBuildError(f"{file}: expected one steady-state table, found {found}")

    tables = {}
    for part, mark in (("drain", "to CO2 to CO2*,"), ("imbibe", "to CO2, fraction to Brine, to")):
        matches = [item for item in _page(pages, mark, "Unsteady State", "Terminal Conditions")]
        if len(matches) != 1:
            raise HarveyBuildError(f"{file}: end-point table {part} not found")
        number, text = matches[0]
        tables[part] = (number, _well_rows(text, 13))
    page_drain, drain = tables["drain"]
    page_imbibe, imbibe = tables["imbibe"]
    if drain.keys() != imbibe.keys() or len(drain) != 4:
        raise HarveyBuildError(f"{file}: end-point tables list different samples")
    for (well, label), row in drain.items():
        other = imbibe[well, label]
        places = (f"page {page_drain}, sample {label}", f"page {page_imbibe}, sample {label}")
        sample = build.sample(CORELAB, well, label, float(row[1]), file, places[0])
        _brine(build, sample, "brine-before-unsteady", file, places[0], row[7], lab,
               f"Specific permeability to brine before the test. {protocol}", 1700, row[2])  # fmt: skip
        experiment = _two_phase(build, sample, "unsteady-state", file, places[0], lab,
                                f"Unsteady-state end points, {protocol}", 1700, row[2],
                                row[3])  # fmt: skip
        _end_points(build, experiment, places, tuple(row[8:11]), tuple(other[8:11]),
                    _number(row[7]))  # fmt: skip


def _well_rows(text: str, width: int) -> dict[tuple[str, str], list[str]]:
    well, rows = "", {}
    for line in text.splitlines():
        heading = re.match(r"Well\s*:\s+DMP (Harvey-\d)", line)
        if heading:
            well = heading[1]
        items = line.split()
        if well and len(items) == width and all(re.fullmatch(_NUMBER, i) for i in items):
            rows[well, items[0]] = items
    return rows


# Mercury injection


def _intrusion(
    build: _Builder, sample: str, file: str, lab: str, protocol: str, points: list[tuple],
) -> None:  # fmt: skip
    """Points are (locator, pressure, mercury saturation, unit of saturation)."""
    for (_, before, *_), (locator, after, *_) in pairwise(points):
        if _number(after) < _number(before):
            build.issue("pressure_slips_back", locator, sample=sample, psia=[before, after])
    experiment = build.experiment(sample, "mercury", "micp", file, points[0][0], lab, protocol)
    experiment.fluids(("mercury", "mercury", "Mercury", "nonwetting"),
                      ("air", "gas", "Air", "wetting"))  # fmt: skip
    for step, (locator, pressure, saturation, unit) in enumerate(points):
        common = {"method": "micp", "step": step, "branch": "drainage"}
        experiment.value("capillary_pressure", pressure, "psia", locator, **common,
                         pressure_phase_a="mercury", pressure_phase_b="gas",
                         pressure_convention="nonwetting_minus_wetting")  # fmt: skip
        experiment.value("saturation", saturation, unit, locator, phase="mercury", **common)


def _curve_defect(points: list[tuple], full: float) -> str | None:
    pressures = [_number(point[1]) for point in points]
    saturations = [_number(point[2]) for point in points]
    if len(points) < 80:
        return "too_few_steps"
    # Pressure may slip by a percent where the low-pressure and high-pressure stages meet.
    falls = any(b < a * (1 - PRESSURE_SLIP) for a, b in pairwise(pressures))
    if falls or any(b < a for a, b in pairwise(saturations)):
        return "not_monotonic"
    if pressures[-1] < 50_000 or abs(saturations[-1] - full) > 0.001 * full:
        return "last_step_missing"
    return None


def harvey1_mercury(build: _Builder, pages: list[str]) -> list[dict]:
    file, protocol = "h1-micp", "Mercury injection, WTC-12-003109, plug endtrim, vacuum 50 micron"
    # Titles of one appendix share its number, while sample spelling and depth rounding vary.
    listed = dict(re.findall(r"APPENDIX (\d+) - .*RESULT OF SAMPLE # (H1_\d+)", "\n".join(pages)))
    tables, facts = defaultdict(list), {}
    for number, text in enumerate(pages, 1):
        title = re.search(r"TABLE (\d+)-([12])\. MERCURY INJECTION DATA .*DEPTH ([\d.]+) M", text)
        if not title:
            continue
        appendix, depth = title[1], float(title[3])
        info = re.search(r"Sample ID: (H1[_-]\d+)", text)
        if title[2] == "1" and info:
            shares = [float(re.search(rf"{name}.*?:\s*([\d.]+) % PV", text)[1])
                      for name in ("Macropores", "Micropores")]  # fmt: skip
            facts[appendix] = (info[1].replace("-", "_"), depth, number, *shares)
        elif "Hg/air" in text:
            if "psi psi m. microns cm3 % % %" not in re.sub(r"\s+", " ", text):
                raise HarveyBuildError(f"page {number}: unexpected mercury table heading")
            # Volume and saturation have four decimals, so two printed without a gap still split.
            text = re.sub(r"( \d\.\d{4})(\d+\.\d{4} )", r"\1 \2", text)
            rows = [line.split() for line in text.splitlines() if re.match(r"[\d.]+ [\d.]+ ", line)]
            if any(len(row) != 8 for row in rows):
                raise HarveyBuildError(f"page {number}: unreadable mercury row")
            tables[appendix] += [
                (f"page {number}, row {i}", row) for i, row in enumerate(rows, 1)
            ]
    if {key: fact[0] for key, fact in facts.items()} != listed or facts.keys() != tables.keys():
        raise HarveyBuildError(f"{file}: samples in the contents and in the tables differ")
    checks = []
    for appendix, (label, depth, page, macro, micro) in facts.items():
        rows = tables[appendix]
        points = [(locator, row[0], row[5], "%") for locator, row in rows]
        defect = _curve_defect(points, 100)
        if any(abs(float(row[5]) + float(row[6]) - 100) > 0.06 for _, row in rows):
            defect = "saturations_do_not_add_up"
        # The report states independently how much mercury entered above 3 and below 0.1 micron.
        edges = [(3.0, macro), (0.1, 100 - micro)]
        inside = all(_brackets(rows, radius, share) for radius, share in edges)
        checks.append({"sample": label, "steps": len(rows), "defect": defect,
                       "poreClassesAgree": inside})  # fmt: skip
        if defect or not inside:
            build.issue(defect or "pore_classes_differ", f"page {page}", sample=label)
        if defect:
            continue
        sample = build.sample(GEOTECH, "Harvey-1", label, depth, file, f"page {page}")
        _intrusion(build, sample, file, "Intertek Geotech", protocol, points)
    return checks


def _brackets(rows: list[tuple], radius: float, share: float) -> bool:
    above = [float(row[5]) for _, row in rows if float(row[3]) >= radius]
    below = [float(row[5]) for _, row in rows if float(row[3]) < radius]
    return (max(above, default=0) - 0.01) <= share <= (min(below, default=100) + 0.01)


def corelab_mercury(build: _Builder, pages: list[str]) -> list[dict]:
    file, protocol = "scal2016", "Mercury injection on plug offcut, HOU-150878"
    tables, places = defaultdict(list), {}
    for number, text in enumerate(pages, 1):
        head = re.search(
            r"Sample Identification : (\S+)\s+Well : DMP (Harvey-\d) Sample Depth, m : ([\d.]+)",
            text,
        )
        if not head or "psia Vp Vp microns" not in re.sub(r"\s+", " ", text):
            continue
        rows = [line.split() for line in text.splitlines() if re.match(r"[\d.]+ [\d.]+ ", line)]
        if any(len(row) != 11 for row in rows):
            raise HarveyBuildError(f"page {number}: unreadable mercury row")
        key = (head[2], head[1], float(head[3]))
        places.setdefault(key, number)
        tables[key] += [(f"page {number}, row {i}", row) for i, row in enumerate(rows, 1)]
    checks = []
    for (well, label, depth), rows in tables.items():
        if well == "Harvey-2":
            build.missing[f"{file}:mercury_curve:well_out_of_scope"] += 1
            continue
        points = [(locator, row[0], row[1], "fraction") for locator, row in rows]
        defect = _curve_defect(points, 1)
        if any(abs(float(row[1]) + float(row[2]) - 1) > 0.0015 for _, row in rows):
            defect = "saturations_do_not_add_up"
        checks.append({"sample": f"{well} {label}", "steps": len(rows), "defect": defect})
        if defect:
            build.issue(defect, f"page {places[well, label, depth]}", sample=label)
            continue
        sample = build.sample(CORELAB, well, label, depth, file, points[0][0].split(",")[0])
        _intrusion(build, sample, file, "Core Laboratories Australia", protocol, points)
    return checks


# Mineralogy

_MINERALS = {
    "Quartz": "quartz", "K-feldspar (microcline)": "K-feldspar", "Kaolin": "kaolin",
    "Illite / muscovite": "illite and mica", "Smectite": "smectite", "Halite": "halite",
    "Berthierine": "berthierine", "High magnesium calcite": "high-magnesium calcite",
    "Plagioclase feldspar (albite)": "plagioclase",
    "Mixed layer Illite-smectite": "illite/smectite", "Dolomite": "dolomite",
    "Calcite": "calcite", "Ankerite": "ankerite",
}  # fmt: skip
_COLUMNS_2016 = (
    "quartz", "K-feldspar", "plagioclase", "calcite", "hematite", "goethite", "pyrite", None,
    "illite/smectite", "illite and mica", "kaolin", "chlorite",
)  # fmt: skip


def _minerals(build, sample, file, locator, lab, protocol, minerals: list[tuple]) -> None:
    experiment = build.experiment(sample, "xrd", "xrd", file, locator, lab, protocol)
    total = 0.0
    for constituent, original, raw, place in minerals:
        experiment.value("mineral_mass_fraction", raw, "%", place, method="xrd",
                         constituent=constituent, series=f"mineral:{constituent}",
                         note=f"Reported as {original}")  # fmt: skip
        total += _number(raw) or 0
    if abs(total - 100) > 0.5:
        build.issue("mineral_total", locator, sample=sample, percent=round(total, 2))


def harvey1_minerals(build: _Builder, sheets: dict) -> None:
    file, (name, cells) = "h1-xrd", next(iter(sheets.items()))
    if cells["A2"] != "Depth" or [cells[f"{c}2"] for c in "BCDEFGHIJKLMN"] != list(_MINERALS):
        raise HarveyBuildError(f"{name}: unexpected mineral columns")
    plugs = {row["depth_m"]: row["original_sample_label"] for row in build.samples.values()
             if row["sample_id"].startswith(f"harvey-1:{GEOTECH}:")}  # fmt: skip
    for row in _rows(cells):
        depth = cells.get(f"A{row}")
        if row < 4 or not isinstance(depth, int | float):
            continue
        if depth not in plugs:
            build.issue("no_plug_at_depth", f"{name}!A{row}", depth=depth)
            continue
        # Report LS1200 names these offcuts by plug number, for example H1-001 at 897.63 m.
        sample = build.sample(GEOTECH, "Harvey-1", plugs[depth], float(depth), file,
                              f"{name}!A{row}")  # fmt: skip
        minerals = [
            (_MINERALS[title], title, cells[f"{column}{row}"], f"{name}!{column}{row}")
            for column, title in zip("BCDEFGHIJKLMN", _MINERALS, strict=True)
            if f"{column}{row}" in cells
        ]
        build.missing[f"{file}:mineral_mass_fraction:blank_cell"] += 13 - len(minerals)
        _minerals(build, sample, file, f"{name}!A{row}", "Geotech",
                  "Quantitative XRD by Siroquant, LS1200, plug offcut", minerals)  # fmt: skip


def corelab_minerals(build: _Builder, pages: list[str], sheets: dict) -> None:
    file = "h34-xrd"
    matches = list(_page(pages, "Whole Rock Mineralogy (Weight %)", "Table 2"))
    if len(matches) != 1:
        raise HarveyBuildError(f"{file}: mineral table not found")
    number, text = matches[0]
    if "Harvey 2, Harvey 3, and Harvey 4 Wells" not in text:
        raise HarveyBuildError(f"{file}: unexpected wells in the mineral table")
    groups = {}
    for well, cells in sheets.items():
        for row in _rows(cells):
            if row > 1:
                key = (_key(cells[f"A{row}"]), round(float(cells[f"B{row}"]), 2))
                groups[key] = (well, [float(cells[f"{c}{row}"]) for c in "CDE"])
    line = re.compile(rf"(?:(PSH) )?(\w+) ([\d,]+\.\d\d)((?: {_NUMBER}){{12}}) [\d-]+%\s*")
    seen = set()
    for match in filter(None, map(line.fullmatch, text.splitlines())):
        label = f"{match[1]} {match[2]}" if match[1] else match[2]
        depth, values = _number(match[3]), match[4].split()
        key = (_key(label), depth)
        if key not in groups:
            raise HarveyBuildError(f"page {number}: {label} is absent from the spreadsheet")
        seen.add(key)
        well, (clay, carbonate, framework) = groups[key]
        if well == "Harvey-2":
            build.missing[f"{file}:mineral_table:well_out_of_scope"] += 1
            continue
        found = [float(item) for item in values]
        place = f"page {number}, sample {label}"
        comparison = {
            "clay": (sum(found[8:]), clay), "clay_total": (found[7], clay),
            "carbonate": (found[3], carbonate), "framework": (sum(found[:3]), framework),
        }  # fmt: skip
        for group, (left, right) in comparison.items():
            if abs(left - right) > 0.25:
                build.issue("mineral_group_differs", place, group=group,
                            values=[round(left, 2), round(right, 2)])  # fmt: skip
        sample = build.sample(CORELAB, well, label, depth, file, place)
        minerals = [(name, name, raw, place) for name, raw in
                    zip(_COLUMNS_2016, values, strict=True) if name]  # fmt: skip
        _minerals(build, sample, file, place, "Core Laboratories Houston",
                  "X-ray diffraction, 150878G, plug offcut", minerals)  # fmt: skip
    if seen != set(groups):
        raise HarveyBuildError(f"page {number}: {len(groups) - len(seen)} mineral rows were lost")


# Release


def _links(samples: list[dict]) -> list[dict]:
    """Close depths in different programs. A person decides whether the rock is the same."""
    return [
        {"well": left["well_id"], "samples": [left["sample_id"], right["sample_id"]],
         "depthsM": [left["depth_m"], right["depth_m"]]}
        for left, right in combinations(samples, 2)
        if left["well_id"] == right["well_id"]
        and left["sample_id"].split(":")[1] != right["sample_id"].split(":")[1]
        and abs(left["depth_m"] - right["depth_m"]) <= LINK_DISTANCE
    ]  # fmt: skip


def build_release(contents: dict[str, bytes], manifest: dict = MANIFEST):
    """Return the snapshot, the report and the inventory of well log curves."""
    build = _Builder(manifest)
    harvey1_plugs(build, read_xlsx(contents["h1-plugs"]))
    corelab_plugs(build, read_xlsx(contents["h3-plugs"]), "h3-plugs", "Harvey-3", "PRP-15068")
    corelab_plugs(build, read_xlsx(contents["h4-plugs"]), "h4-plugs", "Harvey-4", "PRP-15017")
    base = read_xls(contents["scal2018-base"])
    scal2018_plugs(build, base)
    steady_state_2018(build, read_xlsx(contents["scal2018-ss"]))
    unsteady_state_2018(build, read_xlsx(contents["scal2018-uss"]), base["Pre-Test Kphi"])
    special = read_pdf(contents["scal2016"])
    relative_permeability_2016(build, special)
    mercury = harvey1_mercury(build, read_pdf(contents["h1-micp"]))
    mercury += corelab_mercury(build, special)
    harvey1_minerals(build, read_xlsx(contents["h1-xrd"]))
    corelab_minerals(build, read_pdf(contents["h34-xrd"]), read_xlsx(contents["h34-xrd-table"]))
    logs = {
        key: describe_logs(parse_las(contents[key].decode("latin-1")))
        for key in ("h1-las", "h3-las", "h4-las")
    }
    snapshot = _snapshot(build, manifest)
    return snapshot, _report(build, snapshot, manifest, mercury), logs


def _snapshot(build: _Builder, manifest: dict) -> PublicSnapshot:
    order = {
        "samples": ("sample_id",), "experiments": ("experiment_id",),
        "results": ("experiment_id", "step_index", "series_id"),
        "conditions": ("experiment_id", "condition_id"), "fluids": ("experiment_id", "fluid_id"),
    }  # fmt: skip
    rows = build.rows | {"samples": list(build.samples.values())}
    sections = {}
    for name, keys in order.items():
        ordered = sorted(rows[name], key=lambda row: tuple(row[key] for key in keys))
        identities = Counter(tuple(row[key] for key in keys) for row in ordered)
        if identities and max(identities.values()) > 1:
            raise HarveyBuildError(f"Repeated {name}: {identities.most_common(1)[0][0]}")
        sections[name] = tuple(ordered)
    metadata = ReleaseMetadata(
        ref=ReleaseRef(manifest["dataset_id"], manifest["release"]), title=manifest["title"],
        publisher=manifest["publisher"], source_url=manifest["source_url"],
        license_id="unresolved", license_url=manifest["source_url"],
        attribution=manifest["attribution"], published_at="not published",
    )  # fmt: skip
    return PublicSnapshot(metadata=metadata, **sections)


def _report(build: _Builder, snapshot: PublicSnapshot, manifest: dict, mercury: list) -> dict:
    wells = {row["sample_id"]: row["well_id"] for row in snapshot.samples}
    values, tests = defaultdict(Counter), defaultdict(Counter)
    for row in snapshot.results:
        values[wells[row["sample_id"]]][row["property_code"]] += 1
    for row in snapshot.experiments:
        tests[wells[row["sample_id"]]][row["analysis_type"]] += 1
    blocked = [item["file_name"] for item in manifest["documents"]
               if not item["publication_allowed"]]  # fmt: skip
    return {
        "format": "geolab-release-build", "version": 1,
        "release": {"datasetId": manifest["dataset_id"], "version": manifest["release"]},
        "publicationAllowed": manifest["rights"]["publication_allowed"] and not blocked,
        "filesWithUnresolvedRights": blocked,
        "sources": [{key: item[key] for key in ("file_name", "sha256")}
                    for item in manifest["documents"]],
        "sizes": {name: len(getattr(snapshot, name)) for name in SECTIONS},
        "samplesByWell": dict(sorted(Counter(wells.values()).items())),
        "experimentsByWell": {well: dict(sorted(found.items()))
                              for well, found in sorted(tests.items())},
        "valuesByWell": {well: dict(sorted(found.items()))
                         for well, found in sorted(values.items())},
        "notRecorded": dict(sorted(build.missing.items())),
        "mercuryChecks": mercury,
        "issues": build.issues,
        "possibleSameRock": _links(list(snapshot.samples)),
    }  # fmt: skip


def saved_form(snapshot: PublicSnapshot) -> dict:
    """Lay out the snapshot as a catalog entry and pages, like the public service."""
    ref = {"dataset_id": snapshot.metadata.ref.dataset_id, "version": snapshot.metadata.ref.version}
    entry = ref | {key: value for key, value in vars(snapshot.metadata).items() if key != "ref"}
    pages = []
    for section in sorted(SECTIONS):
        rows = getattr(snapshot, section)
        for page, start in enumerate(range(0, len(rows) or 1, PAGE_SIZE)):
            records = list(rows[start : start + PAGE_SIZE])
            pages.append(ref | {"section": section, "page": page, "row_count": len(records),
                                "records": records})  # fmt: skip
    return {"catalog": [entry], "pages": pages}


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the Harvey core release offline.")
    parser.add_argument("sources", type=Path, help="folder with the archives named in the manifest")
    parser.add_argument("--out", type=Path, required=True, help="new folder; keep it outside Git")
    options = parser.parse_args(arguments)
    try:
        snapshot, report, logs = build_release(open_sources(options.sources))
        outputs = {
            "snapshot.json": saved_form(snapshot), "report.json": report,
            "profile.json": describe_release(snapshot), "logs.json": logs,
        }  # fmt: skip
        options.out.mkdir(parents=True)
        for name, content in outputs.items():
            text = json.dumps(content, ensure_ascii=False, indent=None if name == "snapshot.json"
                              else 2, allow_nan=False)  # fmt: skip
            (options.out / name).write_text(text + "\n", encoding="utf-8")
    except (OSError, ValueError, KeyError) as error:
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
        return 1
    print(json.dumps({key: report[key] for key in ("sizes", "samplesByWell")}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
