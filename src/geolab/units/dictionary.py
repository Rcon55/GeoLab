"""Quantities, their units and the names that files use for them.

Reference twin of ``dictionary.ts``. Shared examples: ``tests/fixtures/dictionary.json``.
Units belong to a dimension. Two quantities of one dimension stay two quantities.
"""

import json
from importlib.resources import files

_SOURCE = json.loads(files(__package__).joinpath("dictionary-v1.json").read_text(encoding="utf-8"))
DIMENSIONS: dict[str, dict] = _SOURCE["dimensions"]
GROUPS: dict[str, str] = _SOURCE["groups"]
DICTIONARY: dict[str, dict] = _SOURCE["quantities"]
AMBIGUOUS_UNITS: list[str] = _SOURCE["ambiguousUnits"]


def _units(quantity: str) -> dict[str, dict]:
    entry = DICTIONARY[quantity]
    units = DIMENSIONS[entry["dimension"]]["units"]
    return {code: unit for code, unit in units.items() if code in entry.get("units", units)}


def unit_entries(quantity: str) -> dict[str, float]:
    """Units of a quantity with their factors, the canonical one first."""
    return {code: unit["factor"] for code, unit in _units(quantity).items()}


def unit_factor(quantity: str, unit: str) -> float:
    """Factor to the canonical unit for a unit named by its code. KeyError for an unknown one."""
    for code, entry in _units(quantity).items():
        if unit == code or unit in entry.get("aliases", ()):
            return entry["factor"]
    raise KeyError(unit)


def log_unit(quantity: str, written: str) -> str | None:
    """The unit that a LAS file means. Case is ignored where it cannot change the unit."""
    key = written.lower().replace("µ", "u").replace("μ", "u")
    for code, entry in _units(quantity).items():
        if key in entry.get("las", ()) or written in entry.get("lasExact", ()):
            return code
    return None


def log_unit_factor(quantity: str, written: str) -> float | None:
    """Factor to the canonical unit, or None when a LAS file names an unknown unit."""
    unit = log_unit(quantity, written)
    return None if unit is None else unit_factor(quantity, unit)


def written_units(quantity: str) -> dict[str, list[str]]:
    """Spellings of the units of a quantity in headers of tables."""
    return {code: entry.get("written", []) for code, entry in _units(quantity).items()}
