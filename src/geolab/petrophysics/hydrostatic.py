"""Hydrostatic capillary pressure for constant fluid densities."""

import math

STANDARD_GRAVITY_M_S2 = 9.80665


def capillary_pressure_pa(height_m: float, density_contrast_kg_m3: float) -> float:
    """Return Pc = P_hc - P_w in Pa above the free-water level.

    Height and water-minus-hydrocarbon density contrast must be finite and
    nonnegative. Assumes static fluids with constant densities.
    """
    if not math.isfinite(height_m) or height_m < 0:
        raise ValueError("Height must be finite and nonnegative.")
    if not math.isfinite(density_contrast_kg_m3) or density_contrast_kg_m3 < 0:
        raise ValueError("Density contrast must be finite and nonnegative.")
    pressure = height_m * density_contrast_kg_m3 * STANDARD_GRAVITY_M_S2
    if not math.isfinite(pressure):
        raise ValueError("Calculated pressure is not finite.")
    return pressure
