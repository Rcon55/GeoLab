import pytest

from geolab.petrophysics.hydrostatic import capillary_pressure_pa


@pytest.mark.parametrize("height,contrast,expected", [(0, 200, 0), (10, 200, 19613.3),
                                                       (100, 200, 196133), (10, 0, 0)])
def test_reference_values(height, contrast, expected):
    assert capillary_pressure_pa(height, contrast) == pytest.approx(expected)


@pytest.mark.parametrize("height,contrast", [(-1, 200), (1, -2), (float("nan"), 1),
                                               (1, float("inf")), (1e308, 1e308)])
def test_invalid_values(height, contrast):
    with pytest.raises(ValueError):
        capillary_pressure_pa(height, contrast)
