import json
import re
from pathlib import Path

import pytest

from geolab.petrophysics.hydrostatic import capillary_pressure_pa

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/hydrostatic_cases.json").read_text(encoding="utf-8")
)


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda case: case["id"])
def test_hydrostatic_parity_fixture(case):
    height = float(case["heightM"])
    contrast = float(case["densityContrastKgM3"])
    if "error" in case:
        with pytest.raises(ValueError, match=f"^{re.escape(case['error'])}$"):
            capillary_pressure_pa(height, contrast)
    else:
        assert capillary_pressure_pa(height, contrast) == pytest.approx(
            case["pressurePa"], abs=FIXTURE["absoluteTolerancePa"], rel=FIXTURE["relativeTolerance"],
        )
