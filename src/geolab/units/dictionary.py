"""Quantities, their units and the names that files use for them.

Reference twin of ``dictionary.ts``. Shared examples: ``tests/fixtures/dictionary.json``.
Units belong to a dimension. Two quantities of one dimension stay two quantities.
"""

import json
import math
import re
from importlib.resources import files
from typing import NamedTuple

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


class UnitRule(NamedTuple):
    """Canonical value = value * factor + offset."""

    factor: float
    offset: float = 0

    def apply(self, value: float) -> float:
        return value * self.factor + self.offset if self.offset else value * self.factor


# A unit of a person or a company: "kgf/cm² = 98066.5 Pa", or "°X = 0.5 K + 3" for temperature.
_OWN_UNIT = re.compile(
    r"([^\s=\[\]](?:[^=\[\]\n]{0,18}[^\s=\[\]])?) = ([0-9][0-9.e+-]{0,24}) (\S{1,8})"
    r"(?: ([+-]) ([0-9][0-9.e+-]{0,24}))?"
)
_CANONICAL = {next(iter(entry["units"])): key for key, entry in DIMENSIONS.items()}


def read_own_unit(code: str) -> tuple[str, str, UnitRule] | None:
    """Symbol, dimension and rule of an own unit. The code says them, so no set is needed."""
    match = _OWN_UNIT.fullmatch(code)
    dimension = _CANONICAL.get(match[3]) if match else None
    if match is None or dimension is None:
        return None
    try:
        factor, offset = float(match[2]), float((match[4] or "") + (match[5] or "0"))
    except ValueError:
        return None
    if not (0 < factor < math.inf and math.isfinite(offset)):
        return None
    if match[4] and not DIMENSIONS[dimension].get("offsets"):
        return None
    return match[1], dimension, UnitRule(factor, offset)


def unit_rules(quantity: str) -> dict[str, UnitRule]:
    """Built-in units of a quantity, the canonical one first."""
    return {
        code: UnitRule(unit["factor"], unit.get("offset", 0))
        for code, unit in _units(quantity).items()
    }


def _dimension(quantity: str) -> str:
    own = _own(quantity)
    return own[0] if own else DICTIONARY[quantity]["dimension"]


def unit_rule(quantity: str, unit: str) -> UnitRule:
    """How a unit named by its code turns into the canonical one. KeyError for an unknown one."""
    for code, entry in _units(quantity).items():
        if unit == code or unit in entry.get("aliases", ()):
            return UnitRule(entry["factor"], entry.get("offset", 0))
    own = read_own_unit(unit)
    if own is None or own[1] != _dimension(quantity):
        raise KeyError(unit)
    return own[2]


def unit_conversion(quantity: str, source: str, target: str) -> UnitRule:
    """From one unit of a quantity to another."""
    a, b = unit_rule(quantity, source), unit_rule(quantity, target)
    return UnitRule(a.factor / b.factor, (a.offset - b.offset) / b.factor)


def unit_factor(quantity: str, unit: str) -> float:
    """Factor to the canonical unit. Refuses a unit that needs an offset too."""
    rule = unit_rule(quantity, unit)
    if rule.offset:
        raise ValueError(f"One factor is not enough for {unit}: the unit has an offset.")
    return rule.factor


def log_unit(quantity: str, written: str) -> str | None:
    """The unit that a LAS file means. Case is ignored where it cannot change the unit."""
    key = written.lower().replace("µ", "u").replace("μ", "u")
    for code, entry in _units(quantity).items():
        if key in entry.get("las", ()) or written in entry.get("lasExact", ()):
            return code
    try:
        unit_rule(quantity, written)
    except KeyError:
        return None
    return written if read_own_unit(written) else None


def log_unit_rule(quantity: str, written: str) -> UnitRule | None:
    """Rule of the unit that a LAS file means, or None when the unit is unknown."""
    unit = log_unit(quantity, written)
    return None if unit is None else unit_rule(quantity, unit)


def log_unit_factor(quantity: str, written: str) -> float | None:
    """Factor to the canonical unit, or None when a LAS file names an unknown unit."""
    unit = log_unit(quantity, written)
    return None if unit is None else unit_factor(quantity, unit)


def written_units(quantity: str) -> dict[str, list[str]]:
    """Spellings of the units of a quantity in headers of tables."""
    return {code: entry.get("written", []) for code, entry in _units(quantity).items()}
