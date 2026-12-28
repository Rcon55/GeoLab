"""Scientific unit factors shared by Core data operations."""

import json
from importlib.resources import files
from typing import Literal

_V1 = json.loads(files(__package__).joinpath("units-v1.json").read_text(encoding="utf-8"))
V1_CONVERSION = _V1["conversion"]

CapillaryQuantity = Literal["capillary_pressure", "saturation"]


def v1_unit_factor(quantity: str, unit: str) -> float:
    """Look up a factor using the pinned version 1 mapping vocabulary."""
    key = _V1["aliases"].get(unit, unit)
    return _V1["quantities"][quantity][key]


def capillary_factor(quantity: CapillaryQuantity, unit: str | None) -> float | None:
    """Return a factor to Pa or fraction, or None for an unsupported declared unit."""
    match quantity, unit:
        case "capillary_pressure", ("Pa" | "kPa" | "MPa" | "bar" | "atm" | "at" | "psi"):
            return float(v1_unit_factor("capillary_pressure_pa", unit))
        case "saturation", ("1" | "%"):
            # Phase and basis belong to the observation. This only scales the fraction.
            return float(v1_unit_factor("water_saturation_fraction", unit))
    return None
