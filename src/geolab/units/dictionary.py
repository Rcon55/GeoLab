"""Quantities, their units and the names that files use for them.

Reference twin of ``dictionary.ts``. Shared examples: ``tests/fixtures/dictionary.json``.
Units belong to a dimension. Two quantities of one dimension stay two quantities.
"""

import json
import re
from importlib.resources import files

_SOURCE = json.loads(files(__package__).joinpath("dictionary-v1.json").read_text(encoding="utf-8"))
DIMENSIONS: dict[str, dict] = _SOURCE["dimensions"]
GROUPS: dict[str, str] = _SOURCE["groups"]
DICTIONARY: dict[str, dict] = _SOURCE["quantities"]
AMBIGUOUS_UNITS: list[str] = _SOURCE["ambiguousUnits"]


# A quantity of a person or a company: own:<dimension>:<built-in quantity or nothing>:<key>.
_OWN = re.compile(r"own:([a-z_]+):([a-z0-9_]*):[0-9a-zA-Z-]{1,64}")


def _own(quantity: str) -> tuple[str, str] | None:
    match = _OWN.fullmatch(quantity)
    if match is None or match[1] not in DIMENSIONS:
        return None
    dimension, base = match.groups()
    known = not base or DICTIONARY.get(base, {}).get("dimension") == dimension
    return (dimension, base) if known else None


def is_own_quantity(quantity: str) -> bool:
    """The id says what its units are, so values stay readable without the set of the person."""
    return _own(quantity) is not None


def base_quantity(quantity: str) -> str:
    """The built-in quantity that an own one is a kind of. Any other id stays as it is."""
    own = _own(quantity)
    return own[1] if own and own[1] else quantity


def _units(quantity: str) -> dict[str, dict]:
    own = _own(quantity)
    entry = {"dimension": own[0]} if own and not own[1] else DICTIONARY[base_quantity(quantity)]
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
